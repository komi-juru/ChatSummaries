/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, Constants, FluxDispatcher, GuildMemberStore, GuildRoleStore, LocaleStore, MessageStore, RestAPI, UserStore } from "@webpack/common";

import { type HistorySource, RateLimitError } from "./collect";
import type { ChatMessage, LogContext } from "./messages";
import type { PeopleTags } from "./people";

export function getDiscordLocale(): string {
    try {
        return LocaleStore.locale || "en-US";
    } catch {
        return "en-US";
    }
}

/** Server nickname when there is one, otherwise the display name. */
export function makeNameResolver(channelId: string) {
    const guildId = ChannelStore.getChannel(channelId)?.guild_id;
    return (author: ChatMessage["author"]): string => {
        if (!author) return "?";
        const nick = guildId ? GuildMemberStore.getMember(guildId, author.id)?.nick : null;
        return nick || author.globalName || author.username || "?";
    };
}

export function displayNameForUserId(channelId: string, userId: string): string {
    const user = UserStore.getUser(userId);
    return makeNameResolver(channelId)(user ? { id: userId, username: user.username, globalName: user.globalName } : knownUsers.get(userId) ?? { id: userId, username: userId });
}

/**
 * Resolves mentions, roles, channels and reply targets for the chat log. Unknown IDs resolve to null.
 * With `people`, every person is written with a tag the summary can later turn into a mention.
 */
export function makeLogContext(channelId: string, people?: PeopleTags): LogContext {
    const baseName = makeNameResolver(channelId);
    const nameOf: LogContext["nameOf"] = people
        ? author => author ? people.label(author.id, baseName(author)) : "?"
        : baseName;
    const guildId = ChannelStore.getChannel(channelId)?.guild_id;
    const safe = <T,>(read: () => T) => { try { return read(); } catch { return null; } };
    return {
        nameOf,
        userName: id => safe(() => {
            const user = UserStore.getUser(id);
            const author = user ? { id, username: user.username, globalName: user.globalName } : knownUsers.get(id);
            return author ? nameOf(author) : null;
        }),
        roleName: id => safe(() => guildId ? GuildRoleStore.getRole(guildId, id)?.name : null),
        channelName: id => safe(() => ChannelStore.getChannel(id)?.name),
        replyAuthor: id => safe(() => {
            const author = MessageStore.getMessage(channelId, id)?.author;
            return author ? nameOf(author) : null;
        })
    };
}

/** The parts of a message in Discord's API response that the summary uses. */
interface ApiUser { id: string; username?: string; global_name?: string | null; bot?: boolean; }
interface ApiMessage {
    id: string;
    type?: number;
    timestamp?: string;
    content?: string;
    author?: ApiUser;
    attachments?: unknown[];
    embeds?: unknown[];
    sticker_items?: unknown[];
    mentions?: ApiUser[];
    message_reference?: { message_id?: string; } | null;
    referenced_message?: { author?: ApiUser; } | null;
}

/** People seen in fetched messages, for mentions of users Discord has not loaded. */
const knownUsers = new Map<string, ChatMessage["author"]>();

const toAuthor = (user: ApiUser): NonNullable<ChatMessage["author"]> =>
    ({ id: user.id, username: user.username, globalName: user.global_name, bot: user.bot });

function fromApi(raw: ApiMessage): ChatMessage {
    for (const user of [raw.author, ...(raw.mentions ?? []), raw.referenced_message?.author]) {
        if (user) knownUsers.set(user.id, toAuthor(user));
    }
    return {
        id: raw.id,
        type: raw.type,
        timestamp: raw.timestamp,
        content: raw.content,
        author: raw.author && toAuthor(raw.author),
        attachments: raw.attachments,
        embeds: raw.embeds,
        sticker_items: raw.sticker_items,
        messageReference: raw.message_reference,
        referencedAuthor: raw.referenced_message?.author && toAuthor(raw.referenced_message.author)
    };
}

/**
 * Hands the people in fetched messages to Discord, the way it does when you scroll to old messages yourself:
 * users it has never seen go into its user cache, and server nicknames are requested. Without this, mentions in
 * the summary show a raw ID instead of a name until those messages are opened in the chat.
 */
const requestedMembers = new Set<string>();

function shareUsers(channelId: string, raws: ApiMessage[]) {
    const unknown = new Map<string, ApiUser>();
    for (const raw of raws) {
        for (const user of [raw.author, ...(raw.mentions ?? []), raw.referenced_message?.author]) {
            if (user && !unknown.has(user.id) && !UserStore.getUser(user.id)) unknown.set(user.id, user);
        }
    }
    for (const user of unknown.values()) FluxDispatcher.dispatch({ type: "USER_UPDATE", user });

    const guildId = ChannelStore.getChannel(channelId)?.guild_id;
    if (!guildId) return;
    const ids = new Set(raws.flatMap(raw => [raw.author?.id, ...(raw.mentions ?? []).map(user => user.id)]));
    // Each member is requested once; the answer arrives shortly after over Discord's own connection.
    const missing = [...ids].filter((id): id is string => !!id && !GuildMemberStore.isMember(guildId, id) && !requestedMembers.has(`${guildId}:${id}`));
    for (const id of missing) requestedMembers.add(`${guildId}:${id}`);
    for (let i = 0; i < missing.length; i += 100) {
        FluxDispatcher.dispatch({ type: "GUILD_MEMBERS_REQUEST", guildIds: [guildId], userIds: missing.slice(i, i + 100) });
    }
}

export const discordHistory: HistorySource = {
    async fetchPage(channelId, before, limit) {
        try {
            const res = await RestAPI.get({
                url: Constants.Endpoints.MESSAGES(channelId),
                query: before ? { limit, before } : { limit }
            });
            const raws = res.body as ApiMessage[];
            try {
                shareUsers(channelId, raws);
            } catch {
                // Names are a nicety; never let them break collection.
            }
            return raws.map(fromApi);
        } catch (error: any) {
            if (error?.status === 429) throw new RateLimitError((Number(error.body?.retry_after) || 1) * 1000);
            throw new Error(error?.body?.message ?? error?.message ?? `HTTP ${error?.status ?? "error"}`);
        }
    },
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    now: () => Date.now()
};
