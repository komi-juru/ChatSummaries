/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, GuildStore, openModal } from "@webpack/common";

import { showToast, Toasts } from "../components/compat";
import { SummaryResultModal } from "../components/SummaryResultModal";
import { DEFAULT_MODEL, getPromptForChannel, settings } from "../settings";
import { type DashboardOptions, failedRuns, getStatus, setStatus } from "../store";
import { generateSummary, postWebhook } from "./api";
import { collectByScrolling, CollectError } from "./collect";
import { discordCollectorEnv, getDiscordLocale, makeNameResolver, returnToPresent } from "./discord";
import { type ChatMessage, formatLog, selectMessages } from "./messages";
import { buildChatLog, buildPrompt, formatWebhookDescription, languageName, splitIntoSegments } from "./prompt";

let collection: AbortController | null = null;

export function cancelCollection() {
    collection?.abort();
}

function saveTxt(channelId: string, messages: ChatMessage[]) {
    const url = URL.createObjectURL(new Blob([formatLog(messages, makeNameResolver(channelId))], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `channel-${channelId}-log.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function collect(channelId: string, rangeHours: number) {
    collection = new AbortController();
    setStatus({ phase: "collecting", collected: 0 });
    try {
        return await collectByScrolling(channelId, Date.now() - rangeHours * 3_600_000, discordCollectorEnv, {
            signal: collection.signal,
            onProgress: count => setStatus({ collected: count })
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
export async function runSummary(channelId: string, options: DashboardOptions, closeDashboard: () => void) {
    if (getStatus().phase !== "idle") return;
    const { apiKey } = settings.store;
    if (!apiKey) return showToast("Set your Gemini API key in the plugin settings first.", Toasts.Type.FAILURE);

    const retry = failedRuns.get(channelId);
    let messages: ChatMessage[];
    let collectedAt: number;
    let rangeHours: number;

    if (retry) {
        ({ messages, collectedAt, rangeHours } = retry);
    } else {
        rangeHours = options.rangeHours;
        let result;
        try {
            result = await collect(channelId, rangeHours);
        } catch (error) {
            setStatus({ phase: "idle" });
            returnToPresent();
            const message = error instanceof CollectError ? error.message : `Collection failed: ${(error as Error)?.message ?? error}`;
            return showToast(message, Toasts.Type.FAILURE);
        }
        collectedAt = Date.now();
        messages = selectMessages(result.messages, collectedAt - rangeHours * 3_600_000, options.authorIds);
        if (!messages.length) {
            setStatus({ phase: "idle" });
            returnToPresent();
            return showToast(options.authorIds.size ? "No messages from the selected users in this time range." : "No messages found in this time range.", Toasts.Type.MESSAGE);
        }
        if (!result.complete) showToast(`Stopped collecting after 3 minutes. Summarizing the ${messages.length} messages collected.`, Toasts.Type.MESSAGE);
        if (options.autoSaveTxt) saveTxt(channelId, messages);
    }

    setStatus({ phase: "summarizing" });
    closeDashboard();
    if (!retry) setTimeout(returnToPresent, 150);

    try {
        const nameOf = makeNameResolver(channelId);
        const chatLog = buildChatLog(splitIntoSegments(messages, rangeHours, collectedAt), nameOf);
        const prompt = buildPrompt({
            language: languageName(getDiscordLocale()),
            customPrompt: getPromptForChannel(channelId),
            oneTimePrompt: options.oneTimePrompt,
            keepFormat: options.keepFormat,
            chatLog: chatLog.text
        });
        const summary = await generateSummary(settings.store.apiModel?.trim() || DEFAULT_MODEL, apiKey, prompt);

        failedRuns.delete(channelId);
        openModal(props => <SummaryResultModal {...props} summary={summary} messageCount={chatLog.messageCount} />);
        sendToWebhook(channelId, summary, chatLog.messageCount);
    } catch (error) {
        const reason = (error as Error)?.message ?? String(error);
        failedRuns.set(channelId, { messages, collectedAt, rangeHours, error: reason });
        showToast(`Summary failed: ${reason} Open the dashboard to retry without collecting again.`, Toasts.Type.FAILURE);
    } finally {
        setStatus({ phase: "idle", collected: 0 });
    }
}
