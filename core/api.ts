/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { PluginNative } from "@utils/types";

import type { NativeResponse } from "../native";
import { type Provider, PROVIDER_NAMES, providerConfig } from "./providers";

type Native = PluginNative<typeof import("../native")>;

// Native helpers are keyed by the plugin name in definePlugin.
function native(): Native {
    const helpers = VencordNative.pluginHelpers.ChatSummaries as Native | undefined;
    if (!helpers) throw new Error("ChatSummaries native helpers are missing. Rebuild Vencord and restart Discord.");
    return helpers;
}

export class ApiError extends Error {
    constructor(message: string, public status: number) {
        super(message);
    }
}

/** Network failures, timeouts, rate limits and server errors are worth one retry; bad keys or requests are not. */
const isTransient = (status: number) => status === 0 || status === 429 || status >= 500;

export interface SummaryRequest {
    provider: Provider;
    apiKey: string;
    model: string;
    /** Chat Completions URL; unused for Gemini. */
    endpoint: string;
}

/** The selected settings for a provider, ready to send. */
export function requestFor(provider: Provider): SummaryRequest {
    return { provider, ...providerConfig(provider) };
}

function toError(name: string, res: NativeResponse): ApiError {
    const message = res.data?.error?.message ?? res.error ?? `${name} HTTP ${res.status}`;
    return new ApiError(message, res.status);
}

async function geminiOnce({ model, apiKey }: SummaryRequest, prompt: string): Promise<string> {
    const res = await native().geminiGenerate(model, apiKey, prompt);
    if (!res.ok) throw toError("Gemini", res);
    const candidate = res.data?.candidates?.[0];
    const text = candidate?.content?.parts?.map((part: { text?: string; }) => part.text ?? "").join("").trim();
    if (text) return text;
    const blocked = res.data?.promptFeedback?.blockReason ?? (candidate?.finishReason === "SAFETY" ? "SAFETY" : null);
    throw new ApiError(blocked ? `Gemini blocked the response (${blocked}).` : "Gemini returned an empty summary.", res.status);
}

/** A Chat Completions body with each provider's quirks. */
function chatPayload(provider: Provider, model: string, prompt: string) {
    const messages = [{ role: "user", content: prompt }];
    if (provider === "openai") {
        // Reasoning models (gpt-5*, o-series) reject temperature/max_tokens and need a low effort to stay fast.
        const reasoning = /^(gpt-5|o\d)/i.test(model);
        return { model, messages, max_completion_tokens: 16384, ...(reasoning ? { reasoning_effort: "low" } : { temperature: 0.3 }) };
    }
    const r1 = /r1|reasoner/i.test(model);
    return { model, messages, stream: false, temperature: 0.3, max_tokens: 8192, ...(r1 ? {} : { thinking: { type: "disabled" } }) };
}

async function chatOnce(request: SummaryRequest, prompt: string): Promise<string> {
    const name = PROVIDER_NAMES[request.provider];
    const res = await native().chatGenerate(request.endpoint, request.apiKey, JSON.stringify(chatPayload(request.provider, request.model, prompt)));
    if (!res.ok) throw toError(name, res);
    const text = String(res.data?.choices?.[0]?.message?.content ?? "").trim();
    if (text) return text;
    throw new ApiError(`${name} returned an empty summary.`, res.status);
}

export async function generateSummary(request: SummaryRequest, prompt: string): Promise<string> {
    const once = () => request.provider === "gemini" ? geminiOnce(request, prompt) : chatOnce(request, prompt);
    try {
        return await once();
    } catch (error) {
        if (!(error instanceof ApiError) || !isTransient(error.status)) throw error;
        await new Promise(resolve => setTimeout(resolve, 1500));
        return once();
    }
}

/** The server a webhook posts to, or null when it cannot be read. */
export async function webhookGuildId(url: string): Promise<string | null> {
    return await native().webhookGuildId(url);
}

export function postWebhook(url: string, payload: unknown) {
    return native().postWebhook(url, payload);
}
