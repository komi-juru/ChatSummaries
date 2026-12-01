/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { ApiKeyInput, GeminiModelInput } from "./components/ApiKeyInput";
import { ChannelSettings } from "./components/ChannelSettings";
import { GlobalPromptInput } from "./components/GlobalPromptInput";
import { PluginLinks } from "./components/PluginLinks";

export const DEFAULT_MODEL = "gemini-3.1-flash-lite";

/** Milliseconds between scroll steps for each collection speed. */
export const COLLECT_INTERVALS = { slow: 600, normal: 400, fast: 250, turbo: 150 } as const;

export interface ChannelConfig {
    id: string;
    prompt: string;
}

// Setting keys are unchanged from earlier versions so saved keys, prompts and channels keep working.
// The settings components import `settings` back, so they are referenced lazily at render time.
export const settings = definePluginSettings({
    ui_githubLink: {
        type: OptionType.COMPONENT,
        component: () => PluginLinks({ pluginName: "ChatSummaries", repo: "https://github.com/komi-juru/chatsummaries" })
    },
    apiKey: {
        type: OptionType.COMPONENT,
        description: "Gemini API Key",
        default: "",
        component: props => ApiKeyInput(props)
    },
    apiModel: {
        type: OptionType.COMPONENT,
        default: DEFAULT_MODEL,
        component: props => GeminiModelInput(props)
    },
    collectSpeed: {
        type: OptionType.SELECT,
        description: "How fast messages are collected by scrolling. Faster settings may miss messages on a slow connection.",
        options: [
            { label: "Slow (safest)", value: "slow" },
            { label: "Normal", value: "normal", default: true },
            { label: "Fast", value: "fast" },
            { label: "Very fast", value: "turbo" }
        ]
    },
    webhookUrl: {
        type: OptionType.STRING,
        description: "Discord Webhook URL (optional: summaries are also posted here)",
        default: ""
    },
    customPrompt: {
        type: OptionType.COMPONENT,
        default: "",
        component: () => GlobalPromptInput()
    },
    channelConfigs: {
        type: OptionType.CUSTOM,
        default: [] as ChannelConfig[]
    },
    channelManager: {
        type: OptionType.COMPONENT,
        component: () => ChannelSettings()
    }
});

/** The channel's own prompt when it has one, otherwise the global prompt. */
export function getPromptForChannel(channelId: string): string {
    const channelPrompt = settings.store.channelConfigs.find(config => config.id === channelId)?.prompt?.trim();
    return channelPrompt || settings.store.customPrompt?.trim() || "";
}
