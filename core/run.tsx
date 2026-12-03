/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Logger } from "@utils/Logger";
import { ChannelStore, GuildStore, openModal } from "@webpack/common";

import { SummaryResultModal } from "../components/SummaryResultModal";
import { toast } from "../components/ui";
import { getPromptForChannel, settings } from "../settings";
import { type CollectMode, type DashboardOptions, failedRuns, getStatus, lastSummaries, type SavedSummary, setStatus } from "../store";
import { generateSummary, postWebhook, requestFor, webhookGuildId } from "./api";
import { collectByScrolling, CollectError } from "./collect";
import { discordCollectorEnv, displayNameForUserId, getDiscordLocale, makeLogContext, returnToPresent } from "./discord";
import { type ChatMessage, formatLog, isConversation, latestMessages, selectMessages } from "./messages";
import { mentionsToNames, PeopleTags } from "./people";
import { buildChatLog, buildPrompt, formatWebhookDescription, languageName, splitBySpan, splitIntoSegments, wholeSpan } from "./prompt";
import { PROVIDER_NAMES, selectedProvider } from "./providers";

const logger = new Logger("ChatSummaries");
let collection: AbortController | null = null;

export function openSavedSummary(saved: SavedSummary) {
    openModal(props => <SummaryResultModal {...props} {...saved} />);
}

export function cancelCollection() {
    collection?.abort();
}

function saveTxt(channelId: string, messages: ChatMessage[]) {
    const url = URL.createObjectURL(new Blob([formatLog(messages, makeLogContext(channelId))], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `channel-${channelId}-log.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const COLLECTING_CLASS = "vc-chatsummaries-collecting";

async function collect(channelId: string, options: DashboardOptions) {
    collection = new AbortController();
    setStatus({ phase: "collecting", collected: 0, wait: undefined });
    const byCount = options.mode === "count";
    // Hide images, videos, GIFs and embeds while scrolling: they are not summarized anyway, and loading them
    // slows the scroll down and makes the chat jump as they appear.
    document.body.classList.add(COLLECTING_CLASS);
    try {
        return await collectByScrolling(channelId, byCount ? 0 : Date.now() - options.rangeHours * 3_600_000, discordCollectorEnv, {
            signal: collection.signal,
            onProgress: count => setStatus({ collected: count }),
            onWait: wait => {
                setStatus({ wait });
                if (wait === "retrying") logger.info("Discord stopped answering while loading older messages; nudging the chat to ask again.");
            },
            targetCount: byCount ? options.messageCount : undefined,
            countsToward: message => isConversation(message, options.includeBots, options.authorIds)
        });
    } finally {
        collection = null;
        document.body.classList.remove(COLLECTING_CLASS);
    }
}

async function sendToWebhook(channelId: string, summary: string, messageCount: number) {
    const url = settings.store.webhookUrl?.trim();
    if (!url) return;
    const channel = ChannelStore.getChannel(channelId);
    const guildName = channel?.guild_id ? GuildStore.getGuild(channel.guild_id)?.name : null;
    // Mentions only show names in the server they come from; anywhere else they become plain names.
    const sameServer = !!channel?.guild_id && await webhookGuildId(url).catch(() => null) === channel.guild_id;
    if (!sameServer) summary = mentionsToNames(summary, id => displayNameForUserId(channelId, id));
    postWebhook(url, {
        allowed_mentions: { parse: [] },
        embeds: [{
            title: `📋 # ${guildName ?? "Direct Messages"}: ${channel?.name || "Unknown Channel"} Summary`,
            description: formatWebhookDescription(summary, messageCount, id => displayNameForUserId(channelId, id)),
            color: 0x2b2d31,
            timestamp: new Date().toISOString()
        }]
    }).then(res => {
        if (res.ok) toast("Sent to webhook!", "success");
        else toast(`Webhook failed: ${res.error ?? `HTTP ${res.status}`}`, "critical");
    }).catch(error => toast(`Webhook failed: ${error?.message ?? error}`, "critical"));
}

/**
 * Collect → summarize → show. Collection happens with the dashboard open (it can be cancelled there);
 * the dashboard closes once there is something to summarize, and the summary arrives in a new window.
 */
export async function runSummary(channelId: string, options: DashboardOptions, closeDashboard: () => void, { retry: useRetry }: { retry: boolean; }) {
    if (getStatus().phase !== "idle") return;
    try {
        await summarize(channelId, options, closeDashboard, useRetry);
    } catch (error) {
        // Anything unexpected must never leave the plugin stuck in a busy state.
        logger.error("Summary run failed", error);
        toast(`Summary failed: ${(error as Error)?.message ?? error}`, "critical");
    } finally {
        collection = null;
        setStatus({ phase: "idle", collected: 0 });
    }
}

async function summarize(channelId: string, options: DashboardOptions, closeDashboard: () => void, useRetry: boolean) {
    const request = requestFor(selectedProvider());
    if (!request.apiKey) return toast(`Set your ${PROVIDER_NAMES[request.provider]} API key in the plugin settings first.`, "critical");

    // A new collection replaces a failed one; Retry reuses its messages.
    const retry = useRetry ? failedRuns.get(channelId) : undefined;
    if (!useRetry) failedRuns.delete(channelId);
    let messages: ChatMessage[];
    let collectedAt: number;
    let mode: CollectMode;
    let rangeHours: number;

    if (retry) {
        ({ messages, collectedAt, mode, rangeHours } = retry);
    } else {
        ({ mode, rangeHours } = options);
        let result;
        try {
            result = await collect(channelId, options);
        } catch (error) {
            setStatus({ phase: "idle" });
            returnToPresent();
            const message = error instanceof CollectError ? error.message : `Collection failed: ${(error as Error)?.message ?? error}`;
            return toast(message, "critical");
        }
        collectedAt = Date.now();
        const conversation = result.messages.filter(message => isConversation(message, options.includeBots, options.authorIds));
        // Count mode takes the newest N conversation messages first, then applies the user filter to those.
        messages = mode === "count"
            ? selectMessages(latestMessages(selectMessages(conversation, 0), options.messageCount), 0, options.authorIds)
            : selectMessages(conversation, collectedAt - rangeHours * 3_600_000, options.authorIds);
        if (!messages.length) {
            setStatus({ phase: "idle" });
            returnToPresent();
            const scope = mode === "count" ? `the last ${options.messageCount} messages` : "this time range";
            return toast(options.authorIds.size ? `No messages from the selected users in ${scope}.` : `No messages found in ${scope}.`);
        }
        if (!result.complete) toast(`Collection stopped early (time limit, or Discord stopped loading older messages). Summarizing the ${messages.length} messages collected.`);
        if (options.autoSaveTxt) saveTxt(channelId, messages);
    }

    setStatus({ phase: "summarizing" });
    closeDashboard();
    if (!retry) setTimeout(returnToPresent, 150);

    try {
        const segments = options.format === "topics" ? wholeSpan(messages)
            : mode === "count" ? splitBySpan(messages) : splitIntoSegments(messages, rangeHours, collectedAt);
        const people = new PeopleTags();
        const chatLog = buildChatLog(segments, makeLogContext(channelId, people));
        const prompt = buildPrompt({
            language: languageName(getDiscordLocale()),
            customPrompt: getPromptForChannel(channelId),
            oneTimePrompt: options.oneTimePrompt,
            keepFormat: options.keepFormat,
            format: options.format,
            chatLog: chatLog.text
        });
        const summary = people.resolve(await generateSummary(request, prompt));

        failedRuns.delete(channelId);
        const saved = { channelId, summary, messageCount: chatLog.messageCount, createdAt: Date.now() };
        lastSummaries.set(channelId, saved);
        openSavedSummary(saved);
        sendToWebhook(channelId, summary, chatLog.messageCount);
    } catch (error) {
        const reason = (error as Error)?.message ?? String(error);
        failedRuns.set(channelId, { messages, collectedAt, mode, rangeHours, error: reason });
        toast(`Summary failed: ${reason} Open the dashboard to retry without collecting again.`, "critical");
    }
}
