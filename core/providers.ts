/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { settings } from "../settings";

export type Provider = "gemini" | "deepseek" | "openai";
export type ChatProvider = Exclude<Provider, "gemini">;

export const PROVIDERS: Provider[] = ["gemini", "deepseek", "openai"];
export const PROVIDER_NAMES: Record<Provider, string> = { gemini: "Gemini", deepseek: "DeepSeek", openai: "OpenAI" };
export const DEFAULT_MODELS: Record<Provider, string> = { gemini: "gemini-3.1-flash-lite", deepseek: "deepseek-v4-flash", openai: "gpt-5.6-luna" };

// Both speak the OpenAI Chat Completions format, so any compatible endpoint (OpenRouter, Groq, Ollama...) works.
export const CHAT_ENDPOINTS: Record<ChatProvider, string> = {
    deepseek: "https://api.deepseek.com/chat/completions",
    openai: "https://api.openai.com/v1/chat/completions"
};

/** Setting keys holding each provider's key, model and endpoint. Gemini keeps the keys older versions used. */
export const SETTING_KEYS = {
    gemini: { apiKey: "apiKey", model: "apiModel" },
    deepseek: { apiKey: "deepseekApiKey", model: "deepseekModel", baseUrl: "deepseekBaseUrl" },
    openai: { apiKey: "openaiApiKey", model: "openaiModel", baseUrl: "openaiBaseUrl" }
} as const;

export function selectedProvider(): Provider {
    const engine = settings.store.summaryEngine;
    return PROVIDERS.includes(engine as Provider) ? engine as Provider : "gemini";
}

/** The provider's key, model and endpoint, with defaults filled in. */
export function providerConfig(provider: Provider) {
    const store = settings.store as unknown as Record<string, string | undefined>;
    const keys: { apiKey: string; model: string; baseUrl?: string; } = SETTING_KEYS[provider];
    return {
        apiKey: store[keys.apiKey]?.trim() ?? "",
        model: store[keys.model]?.trim() || DEFAULT_MODELS[provider],
        endpoint: provider === "gemini" ? "" : store[keys.baseUrl!]?.trim() || CHAT_ENDPOINTS[provider]
    };
}
