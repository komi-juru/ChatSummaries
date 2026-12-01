/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { ApiKeysManager } from "./components/ApiKeyInput";
import { ChannelSettings } from "./components/ChannelSettings";
import { GlobalPromptInput } from "./components/GlobalPromptInput";
import { PluginLinks } from "./components/PluginLinks";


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
    summaryEngine: {
        type: OptionType.SELECT,
        description: "AI used to write summaries.",
        options: [
            { label: "Gemini", value: "gemini", default: true },
            { label: "DeepSeek", value: "deepseek" },
            { label: "OpenAI", value: "openai" }
        ]
    },
    ui_apiKeys: {
        type: OptionType.COMPONENT,
        component: () => ApiKeysManager({})
    },
    // Gemini keeps the setting names older versions used, so saved keys keep working.
    apiKey: { type: OptionType.CUSTOM, default: "" },
    apiModel: { type: OptionType.CUSTOM, default: "" },
    deepseekApiKey: { type: OptionType.CUSTOM, default: "" },
    deepseekModel: { type: OptionType.CUSTOM, default: "" },
    deepseekBaseUrl: { type: OptionType.CUSTOM, default: "" },
    openaiApiKey: { type: OptionType.CUSTOM, default: "" },
    openaiModel: { type: OptionType.CUSTOM, default: "" },
    openaiBaseUrl: { type: OptionType.CUSTOM, default: "" },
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
