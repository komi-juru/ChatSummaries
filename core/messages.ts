/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** The parts of a Discord message this plugin reads. No Discord imports, so this file is unit-testable. */
export interface ChatMessage {
    id: string;
    timestamp?: unknown;
    content?: string;
    author?: { id: string; username?: string; globalName?: string | null; };
    attachments?: unknown[];
    embeds?: unknown[];
    sticker_items?: unknown[];
    stickerItems?: unknown[];
}

export type NameResolver = (author: ChatMessage["author"]) => string;

export function getMessageTime(message: ChatMessage): number {
    const timestamp = message?.timestamp as any;
    if (timestamp == null) return 0;
    if (typeof timestamp === "number") return timestamp;
    if (typeof timestamp.toDate === "function") return timestamp.toDate().getTime();
    if (typeof timestamp === "object" && typeof timestamp.valueOf === "function" && typeof timestamp.valueOf() === "number") return timestamp.valueOf();
    return new Date(timestamp).getTime() || 0;
}

/** Messages at or after the cutoff (0 = no cutoff), oldest first, optionally limited to some authors. */
export function selectMessages(messages: Iterable<ChatMessage>, cutoff: number, authorIds: ReadonlySet<string> = new Set()): ChatMessage[] {
    return Array.from(messages)
        .filter(message => !cutoff || getMessageTime(message) >= cutoff)
        .filter(message => authorIds.size === 0 || (message.author != null && authorIds.has(message.author.id)))
        .sort((a, b) => getMessageTime(a) - getMessageTime(b));
}

/** The newest `count` messages, oldest first. */
export function latestMessages(messages: ChatMessage[], count: number): ChatMessage[] {
    return messages.length > count ? messages.slice(messages.length - count) : messages;
}

/** Laughs, punctuation and other filler that carry no content for a summary. */
const LOW_VALUE = /^[ㅋㅎㅠㅜw?!~.\s]+$/i;

/** One chat-log line for the model, or null when the message has nothing to summarize. */
export function describeForSummary(message: ChatMessage, nameOf: NameResolver): string | null {
    let text = message.content ?? "";
    if (LOW_VALUE.test(text)) text = "";
    if (message.attachments?.length) text += " [Attachment]";
    if (message.embeds?.length && !text.includes("http")) text += " [Link/Embed]";
    if (message.sticker_items?.length || message.stickerItems?.length) text += " [Sticker]";
    text = text.trim();
    return text ? `${nameOf(message.author)}: ${text}` : null;
}

/** Plain-text log for the TXT export. */
export function formatLog(messages: ChatMessage[], nameOf: NameResolver): string {
    return messages
        .map(message => `[${new Date(getMessageTime(message)).toLocaleString()}] ${nameOf(message.author)}: ${message.content ?? ""}`)
        .join("\n");
}
