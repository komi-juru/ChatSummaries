/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { PluginNative } from "@utils/types";

import type { NativeResponse } from "../native";

type Native = PluginNative<typeof import("../native")>;

// Native helpers are registered under the plugin's folder name, which differs by install (e.g. "chatsummaries").
function native(): Native {
    const helpers = VencordNative.pluginHelpers as Record<string, Native | undefined>;
    const match = helpers.ChatSummaries ?? Object.entries(helpers).find(([name]) => name.toLowerCase() === "chatsummaries")?.[1];
    if (!match) throw new Error("ChatSummaries native helpers are missing. Rebuild Vencord and restart Discord.");
    return match;
}

export class GeminiError extends Error {
    constructor(message: string, public status: number) {
        super(message);
    }
}

/** Network failures, timeouts, rate limits and server errors are worth one retry; bad keys or requests are not. */
const isTransient = (status: number) => status === 0 || status === 429 || status >= 500;

function toError(res: NativeResponse): GeminiError {
    const message = res.data?.error?.message ?? res.error ?? `Gemini HTTP ${res.status}`;
    return new GeminiError(message, res.status);
}

async function requestOnce(model: string, apiKey: string, prompt: string): Promise<string> {
    const res = await native().geminiGenerate(model, apiKey, prompt);
    if (!res.ok) throw toError(res);
    const candidate = res.data?.candidates?.[0];
    const text = candidate?.content?.parts?.map((part: { text?: string; }) => part.text ?? "").join("").trim();
    if (text) return text;
    const blocked = res.data?.promptFeedback?.blockReason ?? (candidate?.finishReason === "SAFETY" ? "SAFETY" : null);
    throw new GeminiError(blocked ? `Gemini blocked the response (${blocked}).` : "Gemini returned an empty summary.", res.status);
}

export async function generateSummary(model: string, apiKey: string, prompt: string): Promise<string> {
    try {
        return await requestOnce(model, apiKey, prompt);
    } catch (error) {
        if (!(error instanceof GeminiError) || !isTransient(error.status)) throw error;
        await new Promise(resolve => setTimeout(resolve, 1500));
        return requestOnce(model, apiKey, prompt);
    }
}

export function postWebhook(url: string, payload: unknown) {
    return native().postWebhook(url, payload);
}
