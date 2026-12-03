/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { type ChatMessage, getMessageTime } from "./messages";

/**
 * Collects history the same way a person would: by scrolling the chat up, a screen at a time, so Discord
 * renders each part and loads older messages when the top is reached.
 * The Discord-facing parts are passed in, so the stopping rules can be tested without Discord.
 */
export interface CollectorEnv {
    /** Messages Discord has loaded for the channel, oldest first, and whether it is still fetching older ones. */
    getLoaded(channelId: string): { messages: ChatMessage[]; hasMoreBefore?: boolean; loading?: boolean; };
    getSelectedChannelId(): string | null | undefined;
    /**
     * Scrolls the chat up by about one screen. "moved" when it moved, "top" when it was already at the top
     * (where Discord loads older messages), "missing" when the chat scroller cannot be found.
     */
    scrollUp(): ScrollResult;
    /** Scrolls down a little, like a person nudging the wheel, so Discord notices the next move to the top again. */
    nudge?(): void;
    /** Whether real messages (not blank space or loading placeholders) are shown at the top of the chat. */
    isRendered?(): boolean;
    now(): number;
}

export type ScrollResult = "moved" | "top" | "missing";

/** What collection is doing right now, shown while it runs. */
export type CollectWait = "scrolling" | "loading" | "rendering" | "retrying";

export type CollectFailure = "cancelled" | "channel_changed" | "no_scroller";

export class CollectError extends Error {
    constructor(public reason: CollectFailure) {
        super({
            cancelled: "Collection cancelled.",
            channel_changed: "Collection stopped because you switched channels. Stay in the channel until collection finishes.",
            no_scroller: "Could not find the chat to scroll. Open the channel's chat and try again."
        }[reason]);
    }
}

export interface CollectResult {
    messages: ChatMessage[];
    /** False when collection stopped early: at the time cap, or because Discord stopped loading older messages. */
    complete: boolean;
}

export interface CollectOptions {
    onProgress?(count: number): void;
    /** Called when what collection is waiting for changes. */
    onWait?(wait: CollectWait): void;
    signal?: AbortSignal;
    intervalMs?: number;
    /** Stop after this long even if older messages remain. */
    maxDurationMs?: number;
    /** Ticks at the top without new messages (while Discord is not loading) before assuming the channel has no more. */
    idleTicks?: number;
    /** Stop once this many messages are collected (message-count mode). */
    targetCount?: number;
    /** Which messages count toward `targetCount` (e.g. not bots); all of them by default. */
    countsToward?(message: ChatMessage): boolean;
}

const MISSING_SCROLLER_TICKS = 3;
/** Give up waiting for the screen after this many steps, so a layout we cannot read never blocks collection. */
const MAX_RENDER_WAIT_TICKS = 15;
/**
 * Stop trusting Discord's "loading" flag after this many steps (about 8s): when a request for older messages is
 * dropped or rate limited, the flag can stay on and collection would wait forever without scrolling.
 */
const MAX_LOADING_TICKS = 20;

export function collectByScrolling(channelId: string, cutoff: number, env: CollectorEnv, options: CollectOptions = {}): Promise<CollectResult> {
    // One screen every 0.4s. At the top, 40 steps without anything new (about 16s) end collection.
    const { onProgress, signal, intervalMs = 400, maxDurationMs = 300_000, idleTicks = 40, targetCount = Infinity } = options;
    const { countsToward = () => true, onWait } = options;
    const collected = new Map<string, ChatMessage>();
    let counted = 0;
    const startedAt = env.now();
    let idle = 0;
    let missingScroller = 0;
    let wasLoading = false;
    let atTop = true;
    let renderWait = 0;
    let renderTimeouts = 0;
    let loadingTicks = 0;
    let loadingStuckOnce = false;
    /** After a nudge, the next step scrolls back up even though Discord may still say it is loading. */
    let retryScroll = false;
    let lastWait: CollectWait | undefined;
    const report = (wait: CollectWait) => {
        if (wait !== lastWait) onWait?.(wait);
        lastWait = wait;
    };

    return new Promise((resolve, reject) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (result: CollectResult | CollectError) => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", onAbort);
            if (result instanceof CollectError) reject(result);
            else resolve(result);
        };
        const onAbort = () => finish(new CollectError("cancelled"));
        if (signal?.aborted) return onAbort();
        signal?.addEventListener("abort", onAbort);

        const tick = () => {
            try {
                step();
            } catch (error) {
                // An error in a later step would otherwise leave the promise pending forever.
                clearTimeout(timer);
                signal?.removeEventListener("abort", onAbort);
                reject(error);
            }
        };

        const step = () => {
            if (env.getSelectedChannelId() !== channelId) return finish(new CollectError("channel_changed"));

            const loaded = env.getLoaded(channelId);
            const { messages, hasMoreBefore } = loaded;
            loadingTicks = loaded.loading ? loadingTicks + 1 : 0;
            const loadingStuck = loadingTicks >= MAX_LOADING_TICKS;
            if (loadingStuck) {
                loadingTicks = 0;
                loadingStuckOnce = true;
            }
            const loading = Boolean(loaded.loading);
            let added = false;
            for (const message of messages) {
                if (!collected.has(message.id)) {
                    collected.set(message.id, message);
                    if (countsToward(message)) counted++;
                    added = true;
                }
            }
            // If the screen check timed out twice, it cannot read this layout: stop relying on it.
            const rendered = renderTimeouts >= 2 || (env.isRendered?.() ?? true);
            // Only waiting at the top, with nothing loading and the screen drawn, counts toward giving up.
            // Scrolling through loaded messages or waiting for Discord to answer or draw does not.
            idle = added ? 0 : (loading && !loadingStuckOnce) || !atTop || !rendered ? idle : idle + 1;
            onProgress?.(counted);

            const reachedCutoff = cutoff > 0 && messages.length > 0 && getMessageTime(messages[0]) < cutoff;
            if (reachedCutoff || counted >= targetCount || hasMoreBefore === false) {
                return finish({ messages: [...collected.values()], complete: true });
            }
            // Giving up at the top is only trusted as "no older messages" when Discord's loading state was reliable.
            if (idle >= idleTicks) return finish({ messages: [...collected.values()], complete: !loadingStuckOnce });
            if (env.now() - startedAt >= maxDurationMs) {
                return finish({ messages: [...collected.values()], complete: false });
            }

            // Scrolling again while Discord is still fetching can make it skip a page. Wait for the load to finish,
            // then one more step so the new messages are rendered and the scroll position has settled.
            const settling = wasLoading && !loading;
            wasLoading = Boolean(loading);
            // Only scroll on once the messages on screen have actually appeared.
            const waitingForScreen = !rendered && ++renderWait < MAX_RENDER_WAIT_TICKS;
            if (!rendered && !waitingForScreen) renderTimeouts++;
            if (loadingStuck && env.nudge) {
                // Discord says it is still loading but nothing has arrived for a while: nudge the chat down,
                // and the next step scrolls back to the top, which asks Discord for older messages again.
                report("retrying");
                env.nudge();
                retryScroll = true;
            } else if (retryScroll || (!loading && !settling && !waitingForScreen)) {
                retryScroll = false;
                renderWait = 0;
                report("scrolling");
                const scrolled = env.scrollUp();
                if (scrolled === "missing") {
                    if (++missingScroller >= MISSING_SCROLLER_TICKS) return finish(new CollectError("no_scroller"));
                } else {
                    missingScroller = 0;
                    atTop = scrolled === "top";
                }
            } else {
                report(loading || settling ? "loading" : "rendering");
            }

            timer = setTimeout(tick, intervalMs);
        };
        // The first check runs at once: when enough history is already loaded, nothing is scrolled.
        tick();
    });
}
