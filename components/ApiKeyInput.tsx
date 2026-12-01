/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { TextInput } from "@webpack/common";

import { generateSummary } from "../core/api";
import { DEFAULT_MODEL, settings } from "../settings";
import { ApiKeyField, Section } from "../shared/ui";

export function GeminiModelInput({ setValue }: { setValue(value: string): void; }) {
    const { apiModel } = settings.use(["apiModel"]);

    return (
        <Section title="Model">
            <TextInput value={apiModel} placeholder={DEFAULT_MODEL} onChange={(value: string) => {
                settings.store.apiModel = value;
                setValue(value);
            }} />
        </Section>
    );
}

export function ApiKeyInput({ setValue }: { setValue(value: string): void; }) {
    const { apiKey, apiModel } = settings.use(["apiKey", "apiModel"]);

    return (
        <Section title="Gemini API Key">
            <ApiKeyField value={apiKey} resetOn={apiModel}
                onChange={value => {
                    settings.store.apiKey = value;
                    setValue(value);
                }}
                onTest={key => generateSummary(apiModel?.trim() || DEFAULT_MODEL, key, "Reply with OK.")} />
        </Section>
    );
}
