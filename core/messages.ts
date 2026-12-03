/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** The parts of a Discord message this plugin reads. No Discord imports, so this file is unit-testable. */
export interface ChatMessage {
    id: string;
    /** Discord message type: 0 = normal message, 19 = reply; everything else is a system message. */
    type?: number;
    timestamp?: unknown;
    content?: string;
    author?: { id: string; username?: string; globalName?: string | null; bot?: boolean; };
    attachments?: unknown[];
    embeds?: unknown[];
    sticker_items?: unknown[];
    stickerItems?: unknown[];
    messageReference?: { message_id?: string; } | null;
    /** Author of the replied-to message, when it came with this one. */
    referencedAuthor?: ChatMessage["author"] | null;
}

export type NameResolver = (author: ChatMessage["author"]) => string;

/** Turns Discord IDs in messages into names the model (and a reader) can understand. */
export interface LogContext {
    nameOf: NameResolver;
    userName?(id: string): string | null | undefined;
    roleName?(id: string): string | null | undefined;
    channelName?(id: string): string | null | undefined;
    /** Author name of a replied-to message that is not in the collected log. */
    replyAuthor?(messageId: string): string | null | undefined;
}

/** Replaces mentions, custom emojis and timestamps with readable text. */
export function readableContent(content: string, context: LogContext): string {
    return content
        .replace(/<@!?(\d+)>/g, (_, id) => `@${context.userName?.(id) ?? "unknown-user"}`)
        .replace(/<@&(\d+)>/g, (_, id) => `@${context.roleName?.(id) ?? "role"}`)
        .replace(/<#(\d+)>/g, (_, id) => `#${context.channelName?.(id) ?? "channel"}`)
        .replace(/<a?:(\w+):\d+>/g, ":$1:")
        .replace(/<t:(-?\d+)(?::[a-zA-Z])?>/g, (_, seconds) => new Date(Number(seconds) * 1000).toLocaleString());
}

export function getMessageTime(message: ChatMessage): number {
    const timestamp = message?.timestamp as any;
    if (timestamp == null) return 0;
    if (typeof timestamp === "number") return timestamp;
    if (typeof timestamp.toDate === "function") return timestamp.toDate().getTime();
    if (typeof timestamp === "object" && typeof timestamp.valueOf === "function" && typeof timestamp.valueOf() === "number") return timestamp.valueOf();
    return new Date(timestamp).getTime() || 0;
}

const CONVERSATION_TYPES = new Set([0, 19]);

/**
 * Whether a message is part of the conversation: never system messages (joins, pins, boosts, thread notices),
 * and bot or webhook messages only when wanted. Users picked in the user filter always count, even bots.
 */
export function isConversation(message: ChatMessage, includeBots: boolean, authorIds: ReadonlySet<string> = new Set()): boolean {
    if (message.type != null && !CONVERSATION_TYPES.has(message.type)) return false;
    if (!message.author?.bot) return true;
    return includeBots || authorIds.has(message.author.id);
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

/**
 * One chat-log line for the model, or null when the message has nothing to summarize.
 * `inLog` lets replies name their target when the replied-to message was collected too.
 */
export function describeForSummary(message: ChatMessage, context: LogContext, inLog: ReadonlyMap<string, ChatMessage> = new Map()): string | null {
    let text = readableContent(message.content ?? "", context);
    if (LOW_VALUE.test(text)) text = "";
    if (message.attachments?.length) text += " [Attachment]";
    if (message.embeds?.length && !text.includes("http")) text += " [Link/Embed]";
    if (message.sticker_items?.length || message.stickerItems?.length) text += " [Sticker]";
    text = text.trim();
    if (!text) return null;

    const repliedTo = message.messageReference?.message_id;
    const replyName = repliedTo && (inLog.has(repliedTo) ? context.nameOf(inLog.get(repliedTo)!.author)
        : message.referencedAuthor ? context.nameOf(message.referencedAuthor) : context.replyAuthor?.(repliedTo));
    return `${context.nameOf(message.author)}: ${replyName ? `(↪ ${replyName}) ` : ""}${text}`;
}

/** Plain-text log for the TXT export. */
export function formatLog(messages: ChatMessage[], context: LogContext): string {
    return messages
        .map(message => `[${new Date(getMessageTime(message)).toLocaleString()}] ${context.nameOf(message.author)}: ${readableContent(message.content ?? "", context)}`)
        .join("\n");
}
