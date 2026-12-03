/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, GuildMemberStore, GuildRoleStore, LocaleStore, MessageStore, SelectedChannelStore, UserStore } from "@webpack/common";

import type { CollectorEnv } from "./collect";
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
    return makeNameResolver(channelId)(user ? { id: userId, username: user.username, globalName: user.globalName } : { id: userId, username: userId });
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
            return user ? nameOf({ id, username: user.username, globalName: user.globalName }) : null;
        }),
        roleName: id => safe(() => guildId ? GuildRoleStore.getRole(guildId, id)?.name : null),
        channelName: id => safe(() => ChannelStore.getChannel(id)?.name),
        replyAuthor: id => safe(() => {
            const author = MessageStore.getMessage(channelId, id)?.author;
            return author ? nameOf(author) : null;
        })
    };
}

const isScrollable = (element: Element) => {
    const { overflowY } = getComputedStyle(element);
    return overflowY === "scroll" || overflowY === "auto" || overflowY === "overlay";
};

function findChatScroller(): HTMLElement | null {
    let element = document.querySelector<HTMLElement>('[data-list-id="chat-messages"]');
    while (element && element !== document.body) {
        if (isScrollable(element)) return element;
        element = element.parentElement;
    }
    // Fallback for layouts where the list id is missing.
    return Array.from(document.querySelectorAll<HTMLElement>('main [class*="scroller_"]')).find(isScrollable) ?? null;
}

/** Real message rows (placeholders shown while loading have no message id). */
const MESSAGE_ROW = 'li[id^="chat-messages-"]';

/** The id of the highest message row on screen, to tell whether scrolling actually moved. */
function topVisibleRow(scroller: HTMLElement): string | null {
    const viewTop = scroller.getBoundingClientRect().top;
    for (const row of scroller.querySelectorAll<HTMLElement>(MESSAGE_ROW)) {
        if (row.getBoundingClientRect().bottom > viewTop) return row.id;
    }
    return null;
}

/** Scroll steps in a row after which the same message was still at the top of the screen. */
let stuckSteps = 0;
let lastTopRow: string | null = null;

export const discordCollectorEnv: CollectorEnv = {
    getLoaded(channelId) {
        const loaded = MessageStore.getMessages(channelId);
        return {
            messages: loaded?._array ?? [],
            hasMoreBefore: loaded?.hasMoreBefore,
            loading: Boolean(loaded?.loadingMore || MessageStore.isLoadingMessages?.(channelId))
        };
    },
    getSelectedChannelId: () => SelectedChannelStore.getChannelId(),
    scrollUp() {
        const scroller = findChatScroller();
        if (!scroller) return "missing";
        const atTop = scroller.scrollTop <= 1;
        // When images, videos or embeds above finish loading, Discord pushes the chat back down to keep the
        // messages on screen in place, which can cancel out a step completely. If the top message has not
        // changed for a few steps, jump to the top of what is loaded instead; those messages are already
        // collected, and the top is where Discord loads older ones.
        const topRow = topVisibleRow(scroller);
        stuckSteps = !atTop && topRow !== null && topRow === lastTopRow ? stuckSteps + 1 : 0;
        lastTopRow = topRow;
        if (stuckSteps >= 2) {
            stuckSteps = 0;
            scroller.scrollTop = 0;
        } else if (atTop) {
            // Setting scrollTop to 0 when it already is 0 changes nothing, so Discord would not load more.
            // Step down a little first so Discord always sees a move to the top.
            scroller.scrollTop = 1;
            scroller.scrollTop = 0;
        } else {
            // A screen at a time (with some overlap), like a person scrolling, so every message is rendered on the way.
            scroller.scrollTop = Math.max(0, scroller.scrollTop - scroller.clientHeight * 0.8);
        }
        scroller.dispatchEvent(new Event("scroll"));
        return atTop ? "top" : "moved";
    },
    nudge() {
        const scroller = findChatScroller();
        if (!scroller) return;
        scroller.scrollTop += Math.min(400, scroller.clientHeight / 2);
        scroller.dispatchEvent(new Event("scroll"));
    },
    isRendered() {
        const scroller = findChatScroller();
        if (!scroller) return true;
        const view = scroller.getBoundingClientRect();
        // The upper half of the chat must show at least one real message row.
        return Array.from(scroller.querySelectorAll(MESSAGE_ROW)).some(row => {
            const { top, bottom } = row.getBoundingClientRect();
            return bottom > view.top && top < view.top + view.height / 2;
        });
    },
    now: () => Date.now()
};

/** Brings the chat back to the newest messages after collection scrolled it up. */
export function returnToPresent() {
    try {
        const jumpButton = document.querySelector<HTMLButtonElement>('[class*="jumpToPresentBar"] button');
        if (jumpButton) return jumpButton.click();
        const scroller = findChatScroller();
        if (!scroller) return;
        // Discord keeps loading while scrolling down, so repeat a few times.
        for (const delay of [0, 100, 300]) setTimeout(() => { scroller.scrollTop = scroller.scrollHeight; }, delay);
    } catch {
        // Returning to the present is a convenience; never let it break the summary.
    }
}
