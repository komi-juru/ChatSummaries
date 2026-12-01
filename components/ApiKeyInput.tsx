/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import ErrorBoundary from "@components/ErrorBoundary";
import { TextInput, useState } from "@webpack/common";

import { generateSummary, requestFor } from "../core/api";
import { CHAT_ENDPOINTS, DEFAULT_MODELS, type Provider, PROVIDER_NAMES, PROVIDERS, selectedProvider, SETTING_KEYS } from "../core/providers";
import { settings } from "../settings";
import { ApiKeyField, ChoiceButtons, Expandable, FieldLabel } from "./ui";

function ProviderSettings({ provider }: { provider: Provider; }) {
    const keys: { apiKey: string; model: string; baseUrl?: string; } = SETTING_KEYS[provider];
    const store = settings.use(["apiKey", "apiModel", "deepseekApiKey", "deepseekModel", "deepseekBaseUrl", "openaiApiKey", "openaiModel", "openaiBaseUrl"]);
    const values: Record<string, string | undefined> = store;
    const apiKey = values[keys.apiKey] ?? "";
    const model = values[keys.model] ?? "";
    const baseUrl = keys.baseUrl ? values[keys.baseUrl] ?? "" : "";
    const set = (key: string, value: string) => { (settings.store as Record<string, unknown>)[key] = value; };

    return (
        <div>
            <FieldLabel>API key</FieldLabel>
            <ApiKeyField value={apiKey} onChange={value => set(keys.apiKey, value)} resetOn={`${provider}|${model}|${baseUrl}`}
                onTest={key => generateSummary({ ...requestFor(provider), apiKey: key }, "Reply with OK.")} />

            <FieldLabel>Model</FieldLabel>
            <TextInput value={model} placeholder={DEFAULT_MODELS[provider]} onChange={(value: string) => set(keys.model, value)} />

            {provider !== "gemini" && <>
                <FieldLabel>Base URL (any OpenAI-compatible API)</FieldLabel>
                <TextInput value={baseUrl} placeholder={CHAT_ENDPOINTS[provider]} onChange={(value: string) => set(keys.baseUrl!, value)} />
            </>}
        </div>
    );
}

function ApiKeysContent() {
    const { apiKey, deepseekApiKey, openaiApiKey } = settings.use(["apiKey", "deepseekApiKey", "openaiApiKey"]);
    const hasKey: Record<Provider, boolean> = { gemini: !!apiKey, deepseek: !!deepseekApiKey, openai: !!openaiApiKey };
    const [selected, setSelected] = useState<Provider>(selectedProvider);

    return (
        <>
            <ChoiceButtons<Provider> value={selected} onChange={setSelected}
                options={PROVIDERS.map(provider => ({ value: provider, label: PROVIDER_NAMES[provider] + (hasKey[provider] ? " ✓" : "") }))} />
            <ProviderSettings provider={selected} />
        </>
    );
}

export const ApiKeysManager = ErrorBoundary.wrap(function ApiKeysManager() {
    return (
        <Expandable header="API keys">
            <ApiKeysContent />
        </Expandable>
    );
}, { noop: true });
