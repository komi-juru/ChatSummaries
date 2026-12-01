/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Card } from "@components/Card";
import { Divider } from "@components/Divider";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { classes } from "@utils/misc";
import type { RenderModalProps } from "@vencord/discord-types";
import { Modal, Slider, TextArea, TextInput, useEffect, useState } from "@webpack/common";

import { displayNameForUserId } from "../core/discord";
import { MESSAGE_COUNTS, TIME_RANGES } from "../core/prompt";
import { PROVIDER_NAMES, providerConfig, selectedProvider } from "../core/providers";
import { cancelCollection, openSavedSummary, runSummary } from "../core/run";
import { settings } from "../settings";
import { type DashboardOptions, dashboardOptions, failedRuns, getStatus, lastSummaries, useSummaryStatus } from "../store";
import { ChoiceButtons, cl, Expandable, Section, toast } from "./ui";

const USER_ID = /^\d{17,20}$/;

/** A slider over a fixed list of values, with evenly spaced stops whatever the values are. */
function StepSlider({ values, value, format, onChange, disabled }: {
    values: readonly number[];
    value: number;
    format(value: number, short?: boolean): string;
    onChange(value: number): void;
    disabled: boolean;
}) {
    const index = Math.max(0, values.indexOf(value));
    return (
        <div className={cl("slider")}>
            <Slider
                // Re-mount when the list changes so the handle starts at the right stop.
                key={values.join()}
                initialValue={index}
                minValue={0}
                maxValue={values.length - 1}
                markers={values.map((_, i) => i)}
                // Markers are narrow: keep labels on one line (1000 → 1k).
                onMarkerRender={i => <span className={cl("marker")}>{format(values[i], true)}</span>}
                onValueRender={i => format(values[Math.round(i)])}
                onValueChange={i => onChange(values[Math.round(i)])}
                stickToMarkers
                disabled={disabled}
            />
        </div>
    );
}

/** Dashboard options mirrored into React state; every change is also kept for the next time the dashboard opens. */
function useDashboardOptions() {
    const [options, setOptions] = useState<DashboardOptions>({ ...dashboardOptions });
    const update = (patch: Partial<DashboardOptions>) => {
        Object.assign(dashboardOptions, patch);
        setOptions({ ...dashboardOptions });
    };
    return [options, update] as const;
}

export function SummaryDashboardModal({ channelId, ...props }: RenderModalProps & { channelId: string; }) {
    const [options, update] = useDashboardOptions();
    const { phase, collected } = useSummaryStatus();
    const [userIdInput, setUserIdInput] = useState("");
    const [, rerender] = useState(0);
    settings.use(["summaryEngine", "apiKey", "deepseekApiKey", "openaiApiKey"]);
    const engine = selectedProvider();
    const { apiKey } = providerConfig(engine);

    const busy = phase !== "idle";
    const byCount = options.mode === "count";
    const collecting = phase === "collecting";
    const failed = failedRuns.get(channelId);
    const lastSummary = lastSummaries.get(channelId);

    // Closing the dashboard while collecting cancels the collection instead of leaving it scrolling unseen.
    useEffect(() => () => { if (getStatus().phase === "collecting") cancelCollection(); }, []);

    const addUser = () => {
        const id = userIdInput.trim();
        if (!USER_ID.test(id)) {
            if (id) toast("That is not a valid user ID.", "critical");
            return;
        }
        update({ authorIds: new Set(options.authorIds).add(id) });
        setUserIdInput("");
    };

    const removeUser = (id: string) => {
        const authorIds = new Set(options.authorIds);
        authorIds.delete(id);
        update({ authorIds });
    };

    const discardFailed = () => {
        failedRuns.delete(channelId);
        rerender(n => n + 1);
    };

    const mainLabel = !apiKey ? `${PROVIDER_NAMES[engine]} API Key Required`
        : collecting ? `Collecting… ${collected}${byCount ? ` / ${options.messageCount}` : ""} messages`
            : busy ? "Summarizing…"
                : "Summarize";

    return (
        <Modal {...props} title="Summary Dashboard">
            {failed && !busy && (
                <Card variant="danger" defaultPadding className={cl("failed")}>
                    <Paragraph className={cl("failed-text")}>Last summary failed: {failed.error}</Paragraph>
                    <div className={cl("row")}>
                        <Button size="small" onClick={() => runSummary(channelId, options, props.onClose, { retry: true })} disabled={!apiKey}>
                            Retry with the {failed.messages.length} collected messages
                        </Button>
                        <Button size="small" variant="secondary" onClick={discardFailed}>Dismiss</Button>
                    </div>
                </Card>
            )}

            <Section
                title="Collect"
                description={byCount
                    ? "Scroll up until this many of the latest messages are collected."
                    : "Scroll up and collect every message from this period."}
            >
                <ChoiceButtons value={options.mode} onChange={mode => update({ mode })} disabled={busy}
                    options={[{ value: "count", label: "Message Count" }, { value: "time", label: "Time Range" }]} />
                {byCount
                    ? <StepSlider values={MESSAGE_COUNTS} value={options.messageCount} format={(count, short) => short && count >= 1000 ? `${count / 1000}k` : String(count)} onChange={messageCount => update({ messageCount })} disabled={busy} />
                    : <StepSlider values={TIME_RANGES} value={options.rangeHours} format={hours => `${hours}h`} onChange={rangeHours => update({ rangeHours })} disabled={busy} />}
            </Section>

            <Section
                title="Format"
                description={options.format === "topics"
                    ? "Group the whole conversation by topic, with what was decided or left open."
                    : "Summarize each time segment separately, in order."}
            >
                <ChoiceButtons value={options.format} onChange={format => update({ format })} disabled={busy}
                    options={[{ value: "topics", label: "By Topic" }, { value: "time", label: "By Time" }]} />
            </Section>

            <Expandable header="Advanced options" initialExpanded={options.showAdvanced} onToggle={showAdvanced => update({ showAdvanced })}>
                <Section title="Additional Prompt" description="One-time instructions, combined with the channel or global prompt.">
                    <TextArea
                        placeholder="e.g. Focus on decisions and deadlines"
                        value={options.oneTimePrompt}
                        onChange={value => update({ oneTimePrompt: value })}
                        rows={2}
                        autosize
                        disabled={busy}
                    />
                </Section>

                <div className={cl("switch")}>
                    <FormSwitch
                        title="Keep Original Formatting (Recommended)"
                        description="If disabled, the AI ignores the standard summary structure and follows only your prompt."
                        value={options.keepFormat}
                        onChange={value => update({ keepFormat: value })}
                        disabled={busy}
                        hideBorder
                    />
                </div>
                <div className={cl("switch")}>
                    <FormSwitch
                        title="Include bot messages"
                        description="Bot and webhook messages are left out unless this is on (bots in the user filter are always kept). System messages such as joins and pins are always left out."
                        value={options.includeBots}
                        onChange={value => update({ includeBots: value })}
                        disabled={busy}
                        hideBorder
                    />
                </div>
                <div className={cl("switch")}>
                    <FormSwitch
                        title="Save collected messages as TXT"
                        description="Downloads a text file of the collected messages before summarizing."
                        value={options.autoSaveTxt}
                        onChange={value => update({ autoSaveTxt: value })}
                        disabled={busy}
                        hideBorder
                    />
                </div>

                <Section title="Filter by User" description="Only summarize messages from these users. Paste a user ID and press Enter or Add.">
                    <div className={cl("row")}>
                        <div className={cl("grow")}>
                            <TextInput
                                placeholder="User ID"
                                value={userIdInput}
                                onChange={setUserIdInput}
                                onKeyDown={event => {
                                    if (event.key !== "Enter") return;
                                    event.preventDefault();
                                    addUser();
                                }}
                                disabled={busy}
                            />
                        </div>
                        <Button size="small" onClick={addUser} disabled={busy || !USER_ID.test(userIdInput.trim())}>Add</Button>
                    </div>
                    {options.authorIds.size > 0 && (
                        <div className={classes(cl("row"), cl("users"))}>
                            {[...options.authorIds].map(id => (
                                <Button key={id} size="small" variant="secondary" disabled={busy} onClick={() => removeUser(id)}>
                                    {displayNameForUserId(channelId, id)} ✕
                                </Button>
                            ))}
                        </div>
                    )}
                </Section>
            </Expandable>

            <Divider className={cl("divider")} />

            <div className={cl("actions")}>
                <Button
                    className={cl("grow")}
                    onClick={() => runSummary(channelId, options, props.onClose, { retry: false })}
                    disabled={busy || !apiKey}
                >
                    {mainLabel}
                </Button>
                {collecting && <Button variant="dangerSecondary" onClick={cancelCollection}>Cancel</Button>}
                {!busy && lastSummary && (
                    <Button variant="secondary" onClick={() => openSavedSummary(lastSummary)}>
                        View Last Summary ({new Date(lastSummary.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})
                    </Button>
                )}
            </div>
            {collecting && <Paragraph className={cl("muted")}>Stay in this channel until collection finishes.</Paragraph>}
        </Modal>
    );
}
