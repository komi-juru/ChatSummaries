/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { TextArea } from "@webpack/common";

import { settings } from "../settings";
import { Section } from "../shared/ui";

export function GlobalPromptInput() {
    const { customPrompt } = settings.use(["customPrompt"]);

    return (
        <Section title="Global Custom Prompt" description="Enter a default prompt to be used across all channels unless overridden.">
            <TextArea
                placeholder="e.g. All outputs must be written in natural English"
                value={customPrompt}
                onChange={(value: string) => { settings.store.customPrompt = value; }}
                rows={4}
                autosize
            />
        </Section>
    );
}
