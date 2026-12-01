/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Logger } from "@utils/Logger";
import { ChannelStore, GuildStore, openModal } from "@webpack/common";

import { showToast, Toasts } from "../components/compat";
import { SummaryResultModal } from "../components/SummaryResultModal";
import { COLLECT_INTERVALS, DEFAULT_MODEL, getPromptForChannel, settings } from "../settings";
import { type CollectMode, type DashboardOptions, failedRuns, getStatus, lastSummaries, type SavedSummary, setStatus } from "../store";
import { generateSummary, postWebhook } from "./api";
import { collectByScrolling, CollectError } from "./collect";
import { discordCollectorEnv, getDiscordLocale, makeLogContext, returnToPresent } from "./discord";
import { type ChatMessage, formatLog, isConversation, latestMessages, selectMessages } from "./messages";
import { buildChatLog, buildPrompt, formatWebhookDescription, languageName, splitBySpan, splitIntoSegments, wholeSpan } from "./prompt";

const logger = new Logger("ChatSummaries");
let collection: AbortController | null = null;

export function openSavedSummary({ summary, messageCount, createdAt }: SavedSummary) {
    openModal(props => <SummaryResultModal {...props} summary={summary} messageCount={messageCount} createdAt={createdAt} />);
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

async function collect(channelId: string, options: DashboardOptions) {
    collection = new AbortController();
    setStatus({ phase: "collecting", collected: 0 });
    const byCount = options.mode === "count";
    try {
        return await collectByScrolling(channelId, byCount ? 0 : Date.now() - options.rangeHours * 3_600_000, discordCollectorEnv, {
            signal: collection.signal,
            onProgress: count => setStatus({ collected: count }),
            targetCount: byCount ? options.messageCount : undefined,
            intervalMs: COLLECT_INTERVALS[settings.store.collectSpeed] ?? COLLECT_INTERVALS.normal,
            countsToward: message => isConversation(message, options.includeBots, options.authorIds)
        });
    } finally {
        collection = null;
    }
}

function sendToWebhook(channelId: string, summary: string, messageCount: number) {
    const url = settings.store.webhookUrl?.trim();
    if (!url) return;
    const channel = ChannelStore.getChannel(channelId);
    const guildName = channel?.guild_id ? GuildStore.getGuild(channel.guild_id)?.name : null;
    postWebhook(url, {
        embeds: [{
            title: `📋 # ${guildName ?? "Direct Messages"}: ${channel?.name || "Unknown Channel"} Summary`,
            description: formatWebhookDescription(summary, messageCount),
            color: 0x2b2d31,
            timestamp: new Date().toISOString()
        }]
    }).then(res => {
        if (res.ok) showToast("Sent to webhook!", Toasts.Type.SUCCESS);
        else showToast(`Webhook failed: ${res.error ?? `HTTP ${res.status}`}`, Toasts.Type.FAILURE);
    }).catch(error => showToast(`Webhook failed: ${error?.message ?? error}`, Toasts.Type.FAILURE));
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
        showToast(`Summary failed: ${(error as Error)?.message ?? error}`, Toasts.Type.FAILURE);
    } finally {
        collection = null;
        setStatus({ phase: "idle", collected: 0 });
    }
}

async function summarize(channelId: string, options: DashboardOptions, closeDashboard: () => void, useRetry: boolean) {
    const { apiKey } = settings.store;
    if (!apiKey) return showToast("Set your Gemini API key in the plugin settings first.", Toasts.Type.FAILURE);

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
            return showToast(message, Toasts.Type.FAILURE);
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
            return showToast(options.authorIds.size ? `No messages from the selected users in ${scope}.` : `No messages found in ${scope}.`, Toasts.Type.MESSAGE);
        }
        if (!result.complete) showToast(`Stopped collecting after 4 minutes. Summarizing the ${messages.length} messages collected.`, Toasts.Type.MESSAGE);
        if (options.autoSaveTxt) saveTxt(channelId, messages);
    }

    setStatus({ phase: "summarizing" });
    closeDashboard();
    if (!retry) setTimeout(returnToPresent, 150);

    try {
        const segments = options.format === "topics" ? wholeSpan(messages)
            : mode === "count" ? splitBySpan(messages) : splitIntoSegments(messages, rangeHours, collectedAt);
        const chatLog = buildChatLog(segments, makeLogContext(channelId));
        const prompt = buildPrompt({
            language: languageName(getDiscordLocale()),
            customPrompt: getPromptForChannel(channelId),
            oneTimePrompt: options.oneTimePrompt,
            keepFormat: options.keepFormat,
            format: options.format,
            chatLog: chatLog.text
        });
        const summary = await generateSummary(settings.store.apiModel?.trim() || DEFAULT_MODEL, apiKey, prompt);

        failedRuns.delete(channelId);
        const saved = { summary, messageCount: chatLog.messageCount, createdAt: Date.now() };
        lastSummaries.set(channelId, saved);
        openSavedSummary(saved);
        sendToWebhook(channelId, summary, chatLog.messageCount);
    } catch (error) {
        const reason = (error as Error)?.message ?? String(error);
        failedRuns.set(channelId, { messages, collectedAt, mode, rangeHours, error: reason });
        showToast(`Summary failed: ${reason} Open the dashboard to retry without collecting again.`, Toasts.Type.FAILURE);
    }
}
