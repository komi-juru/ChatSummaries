/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { type ChatMessage, getMessageTime } from "./messages";

/**
 * Collects history page by page with the same request Discord makes when you scroll up, instead of scrolling the
 * chat itself. Nothing on screen moves, so images, embeds, slow rendering or the chat jumping around cannot stall it.
 * The Discord-facing parts are passed in, so the stopping rules can be tested without Discord.
 */
export interface HistorySource {
    /**
     * Up to `limit` messages older than `before` (or the newest ones without it), newest first like Discord's API.
     * Throws a `RateLimitError` when Discord asks to slow down.
     */
    fetchPage(channelId: string, before: string | undefined, limit: number): Promise<ChatMessage[]>;
    sleep(ms: number): Promise<void>;
    now(): number;
}

export class RateLimitError extends Error {
    constructor(public retryAfterMs: number) {
        super("Rate limited");
    }
}

export class CollectError extends Error {
    constructor(message: string) {
        super(message);
    }
}

/** What collection is doing right now, shown while it runs. */
export type CollectWait = "fetching" | "rateLimited" | "retrying";

export interface CollectResult {
    messages: ChatMessage[];
    /** False when collection stopped early: at the time cap, or after repeated failed requests. */
    complete: boolean;
}

export interface CollectOptions {
    onProgress?(count: number): void;
    onWait?(wait: CollectWait): void;
    signal?: AbortSignal;
    /** Pause between pages, so collecting never hammers Discord. */
    pauseMs?: number;
    /** Stop after this long even if older messages remain. */
    maxDurationMs?: number;
    /** Stop once this many messages are collected (message-count mode). */
    targetCount?: number;
    /** Which messages count toward `targetCount` (e.g. not bots); all of them by default. */
    countsToward?(message: ChatMessage): boolean;
}

/** The page size Discord itself uses when you scroll up. */
export const PAGE_SIZE = 50;
/** Failed requests in a row (not counting rate limits) before giving up. */
const MAX_FAILURES = 3;

export async function collectHistory(channelId: string, cutoff: number, source: HistorySource, options: CollectOptions = {}): Promise<CollectResult> {
    const { onProgress, onWait, signal, pauseMs = 1000, maxDurationMs = 300_000, targetCount = Infinity, countsToward = () => true } = options;
    const collected = new Map<string, ChatMessage>();
    const startedAt = source.now();
    let counted = 0;
    let before: string | undefined;
    let failures = 0;
    const done = (complete: boolean): CollectResult => ({
        // Oldest first, like the chat.
        messages: [...collected.values()].sort((a, b) => getMessageTime(a) - getMessageTime(b) || compareIds(a.id, b.id)),
        complete
    });
    const checkCancelled = () => {
        if (signal?.aborted) throw new CollectError("Collection cancelled.");
    };

    while (true) {
        checkCancelled();
        if (source.now() - startedAt >= maxDurationMs) return done(false);

        let page: ChatMessage[];
        try {
            onWait?.(failures ? "retrying" : "fetching");
            page = await source.fetchPage(channelId, before, PAGE_SIZE);
        } catch (error) {
            checkCancelled();
            if (error instanceof RateLimitError) {
                // Discord says exactly how long to wait; that is not a failure.
                onWait?.("rateLimited");
                await source.sleep(Math.max(error.retryAfterMs, 1000));
                continue;
            }
            if (++failures >= MAX_FAILURES) {
                if (collected.size) return done(false);
                throw new CollectError(`Could not load messages: ${(error as Error)?.message ?? error}`);
            }
            await source.sleep(2000 * failures);
            continue;
        }
        failures = 0;
        checkCancelled();

        for (const message of page) {
            if (collected.has(message.id)) continue;
            collected.set(message.id, message);
            if (countsToward(message)) counted++;
        }
        onProgress?.(counted);

        const oldest = page[page.length - 1];
        // A short page means the start of the channel was reached.
        if (!oldest || page.length < PAGE_SIZE) return done(true);
        if (counted >= targetCount || (cutoff > 0 && getMessageTime(oldest) < cutoff)) return done(true);

        before = oldest.id;
        await source.sleep(pauseMs);
    }
}

/** Discord IDs grow over time; compare them as numbers without losing precision. */
function compareIds(a: string, b: string): number {
    return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
}
