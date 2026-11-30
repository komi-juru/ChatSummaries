/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { findByPropsLazy } from "@webpack";
import { ChannelStore, GuildMemberStore, MessageStore, SelectedChannelStore, UserStore } from "@webpack/common";

import type { CollectorEnv } from "./collect";
import type { ChatMessage } from "./messages";

const LocaleStore = findByPropsLazy("getLocale");

export function getDiscordLocale(): string {
    try {
        return LocaleStore.getLocale?.() ?? "en-US";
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

export const discordCollectorEnv: CollectorEnv = {
    getLoaded(channelId) {
        const loaded = MessageStore.getMessages(channelId) as any;
        return { messages: loaded?._array ?? [], hasMoreBefore: loaded?.hasMoreBefore };
    },
    getSelectedChannelId: () => SelectedChannelStore.getChannelId(),
    scrollToTop() {
        const scroller = findChatScroller();
        if (scroller) scroller.scrollTop = 0;
        return scroller != null;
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
