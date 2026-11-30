/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { type ChatMessage, getMessageTime } from "./messages";

/**
 * Collects history the same way a person would: by scrolling the chat up so Discord loads older messages.
 * The Discord-facing parts are passed in, so the stopping rules can be tested without Discord.
 */
export interface CollectorEnv {
    /** Messages Discord has loaded for the channel, oldest first, and whether it is still fetching older ones. */
    getLoaded(channelId: string): { messages: ChatMessage[]; hasMoreBefore?: boolean; loading?: boolean; };
    getSelectedChannelId(): string | null | undefined;
    /** Scrolls the visible chat to the top; false when the chat scroller cannot be found. */
    scrollToTop(): boolean;
    now(): number;
}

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
    /** False when collection stopped at the time cap before reaching the start of the range. */
    complete: boolean;
}

export interface CollectOptions {
    onProgress?(count: number): void;
    signal?: AbortSignal;
    intervalMs?: number;
    /** Stop after this long even if older messages remain. */
    maxDurationMs?: number;
    /** Ticks without new messages (while Discord is not loading) before assuming the top of the channel was reached. */
    idleTicks?: number;
    /** Stop once this many messages are collected (message-count mode). */
    targetCount?: number;
}

const MISSING_SCROLLER_TICKS = 3;

export function collectByScrolling(channelId: string, cutoff: number, env: CollectorEnv, options: CollectOptions = {}): Promise<CollectResult> {
    // 0.8s per step and 20 idle steps: Discord gets about 16 seconds without new messages before collection ends.
    const { onProgress, signal, intervalMs = 800, maxDurationMs = 240_000, idleTicks = 20, targetCount = Infinity } = options;
    const collected = new Map<string, ChatMessage>();
    const startedAt = env.now();
    let idle = 0;
    let missingScroller = 0;
    let wasLoading = false;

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
            if (env.getSelectedChannelId() !== channelId) return finish(new CollectError("channel_changed"));

            const { messages, hasMoreBefore, loading } = env.getLoaded(channelId);
            let added = false;
            for (const message of messages) {
                if (!collected.has(message.id)) {
                    collected.set(message.id, message);
                    added = true;
                }
            }
            // Time spent waiting for Discord to answer is not "nothing new": only idle ticks count toward giving up.
            idle = added ? 0 : loading ? idle : idle + 1;
            onProgress?.(collected.size);

            const reachedCutoff = cutoff > 0 && messages.length > 0 && getMessageTime(messages[0]) < cutoff;
            if (reachedCutoff || collected.size >= targetCount || hasMoreBefore === false || idle >= idleTicks) {
                return finish({ messages: [...collected.values()], complete: true });
            }
            if (env.now() - startedAt >= maxDurationMs) {
                return finish({ messages: [...collected.values()], complete: false });
            }

            // Scrolling again while Discord is still fetching can make it skip a page. Wait for the load to finish,
            // then one more step so the new messages are rendered and the scroll position has settled.
            const settling = wasLoading && !loading;
            wasLoading = Boolean(loading);
            if (!loading && !settling) {
                if (env.scrollToTop()) missingScroller = 0;
                else if (++missingScroller >= MISSING_SCROLLER_TICKS) return finish(new CollectError("no_scroller"));
            }

            timer = setTimeout(tick, intervalMs);
        };
        // The first check runs at once: when enough history is already loaded, nothing is scrolled.
        tick();
    });
}
