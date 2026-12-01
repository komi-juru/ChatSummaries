/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { Logger } from "@utils/Logger";
import { ChannelStore, GuildStore, SearchableSelect, TextArea, useStateFromStores } from "@webpack/common";

import { type ChannelConfig, settings } from "../settings";
import { cl, Expandable, FieldLabel, Section } from "../shared/ui";

const logger = new Logger("ChatSummaries");

// 0: text, 5: announcement, 11/12: threads
const TEXT_CHANNEL_TYPES = [0, 5, 11, 12];

function useChannelOptions() {
    return useStateFromStores([ChannelStore, GuildStore], () => {
        const options: { label: string; value: string; }[] = [];
        const seen = new Set<string>();
        try {
            const guilds = GuildStore.getGuilds?.() ?? {};
            for (const guildId in guilds) {
                const channels = ChannelStore.getMutableGuildChannelsForGuild?.(guildId) ?? {};
                for (const id in channels) {
                    const channel = channels[id] as typeof channels[string] & { isHidden?(): boolean; };
                    if (!TEXT_CHANNEL_TYPES.includes(channel.type) || seen.has(id) || channel.isHidden?.() || channel.name?.includes("___hidden___")) continue;
                    seen.add(id);
                    options.push({ label: `${channel.name} (${guilds[guildId].name})`, value: id });
                }
            }
            for (const channel of ChannelStore.getSortedPrivateChannels?.() ?? []) {
                if (seen.has(channel.id)) continue;
                seen.add(channel.id);
                options.push({ label: `${channel.name || "Unknown DM"} (Direct Message)`, value: channel.id });
            }
        } catch (e) {
            logger.error("Failed to build the channel list", e);
        }
        return options.sort((a, b) => a.label.localeCompare(b.label));
    });
}

function channelName(id: string): string {
    try {
        const channel = ChannelStore.getChannel?.(id);
        if (channel) return channel.guild_id ? `#${channel.name}` : (channel.name || "Unknown DM");
    } catch { /* noop */ }
    return id;
}

function updateConfigs(update: (configs: ChannelConfig[]) => ChannelConfig[]) {
    settings.store.channelConfigs = update([...(settings.store.channelConfigs ?? [])]);
}

export function ChannelSettings() {
    const channelConfigs: ChannelConfig[] = settings.use(["channelConfigs"]).channelConfigs ?? [];
    const channelOptions = useChannelOptions();

    const add = (id: string) => {
        if (!id || channelConfigs.some(config => config.id === id)) return;
        updateConfigs(configs => [...configs, { id, prompt: "" }]);
    };
    const setPrompt = (id: string, prompt: string) =>
        updateConfigs(configs => configs.map(config => config.id === id ? { ...config, prompt } : config));
    const remove = (id: string) => updateConfigs(configs => configs.filter(config => config.id !== id));

    return (
        <Section title="Channel Prompts" description="Add a channel to give it its own summary prompt. Channels without one use the global prompt.">
            <div className={cl("section")}>
                <SearchableSelect
                    options={channelOptions.filter(option => !channelConfigs.some(config => config.id === option.value))}
                    value={undefined}
                    onChange={add}
                    placeholder="Search channel or DM name to add..."
                    closeOnSelect
                    maxVisibleItems={8}
                />
            </div>

            {!channelConfigs.length && <Paragraph className={cl("muted")}>No channels added. Every channel uses the global prompt.</Paragraph>}
            {channelConfigs.map(config => (
                <Expandable key={config.id} header={<>
                    {channelName(config.id)} <span className={cl("muted")}>· {config.prompt?.trim() ? "Custom prompt" : "Global prompt"}</span>
                </>}>
                    <div className={cl("stack")}>
                        <FieldLabel>Prompt</FieldLabel>
                        <TextArea
                            placeholder="Leave empty to use the global prompt"
                            value={config.prompt}
                            onChange={(value: string) => setPrompt(config.id, value)}
                            rows={3}
                            autosize
                        />
                        <div>
                            <Button size="small" variant="dangerPrimary" onClick={() => remove(config.id)}>Remove</Button>
                        </div>
                    </div>
                </Expandable>
            ))}
        </Section>
    );
}
