/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Divider } from "@components/Divider";
import { FormSwitch } from "@components/FormSwitch";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import type { RenderModalProps } from "@vencord/discord-types";
import { Modal, Slider, TextArea, TextInput, useEffect, useState } from "@webpack/common";
import type { ReactNode } from "react";

import { displayNameForUserId } from "../core/discord";
import { TIME_RANGES } from "../core/prompt";
import { cancelCollection, runSummary } from "../core/run";
import { settings } from "../settings";
import { type DashboardOptions, dashboardOptions, failedRuns, getStatus, useSummaryStatus } from "../store";
import { showToast, Toasts } from "./compat";

const USER_ID = /^\d{17,20}$/;

const muted = { color: "var(--text-muted)" } as const;

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode; }) {
    return (
        <div style={{ marginBottom: 20 }}>
            <Heading tag="h5" style={{ marginBottom: 4 }}>{title}</Heading>
            {description && <Paragraph style={{ ...muted, marginBottom: 8 }}>{description}</Paragraph>}
            {children}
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
    const { apiKey } = settings.use(["apiKey"]);

    const busy = phase !== "idle";
    const collecting = phase === "collecting";
    const failed = failedRuns.get(channelId);

    // Closing the dashboard while collecting cancels the collection instead of leaving it scrolling unseen.
    useEffect(() => () => { if (getStatus().phase === "collecting") cancelCollection(); }, []);

    const addUser = () => {
        const id = userIdInput.trim();
        if (!USER_ID.test(id)) {
            if (id) showToast("That is not a valid user ID.", Toasts.Type.FAILURE);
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

    const mainLabel = !apiKey ? "API Key Required"
        : collecting ? `Collecting… ${collected} messages`
            : busy ? "Summarizing…"
                : failed ? `Retry Summary (${failed.messages.length} messages)`
                    : "Summarize";

    return (
        <Modal {...props} title="Summary Dashboard">
            {failed && !busy && (
                <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, backgroundColor: "var(--background-secondary)" }}>
                    <Paragraph style={{ color: "var(--text-danger)", marginBottom: 6 }}>Last summary failed: {failed.error}</Paragraph>
                    <Paragraph style={muted}>
                        Retry uses the {failed.messages.length} messages already collected.{" "}
                        <a role="button" onClick={discardFailed} style={{ cursor: "pointer" }}>Collect again instead</a>
                    </Paragraph>
                </div>
            )}

            <Section title="Time Range" description="Scroll up and collect every message from this period.">
                <div style={{ padding: "0 8px" }}>
                    <Slider
                        initialValue={options.rangeHours}
                        onValueChange={value => update({ rangeHours: Math.round(value) })}
                        markers={[...TIME_RANGES]}
                        onMarkerRender={marker => `${marker}h`}
                        stickToMarkers
                        disabled={busy || failed != null}
                    />
                </div>
            </Section>

            <Divider style={{ marginBottom: 16 }} />

            <div style={{ marginBottom: 20 }}>
                <a
                    role="button"
                    onClick={() => update({ showAdvanced: !options.showAdvanced })}
                    style={{ ...muted, cursor: "pointer", fontSize: 14, fontWeight: 600, userSelect: "none" }}
                >
                    {options.showAdvanced ? "▼" : "▶"} Advanced Options
                </a>

                {options.showAdvanced && (
                    <div style={{ marginTop: 16 }}>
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

                        <FormSwitch
                            title="Keep Original Formatting (Recommended)"
                            description="If disabled, the AI ignores the standard summary structure and follows only your prompt."
                            value={options.keepFormat}
                            onChange={value => update({ keepFormat: value })}
                            disabled={busy}
                            hideBorder
                        />
                        <FormSwitch
                            title="Save collected messages as TXT"
                            description="Downloads a text file of the collected messages before summarizing."
                            value={options.autoSaveTxt}
                            onChange={value => update({ autoSaveTxt: value })}
                            disabled={busy}
                            hideBorder
                        />

                        <Section title="Filter by User" description="Only summarize messages from these users. Paste a user ID and press Enter or Add.">
                            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                                <div style={{ flex: 1 }}>
                                    <TextInput
                                        placeholder="User ID"
                                        value={userIdInput}
                                        onChange={setUserIdInput}
                                        onKeyDown={event => {
                                            if (event.key !== "Enter") return;
                                            event.preventDefault();
                                            addUser();
                                        }}
                                        disabled={busy || failed != null}
                                    />
                                </div>
                                <Button onClick={addUser} disabled={busy || failed != null || !USER_ID.test(userIdInput.trim())}>Add</Button>
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                {[...options.authorIds].map(id => (
                                    <Button key={id} size="small" variant="secondary" disabled={busy || failed != null} onClick={() => removeUser(id)}>
                                        {displayNameForUserId(channelId, id)} ✕
                                    </Button>
                                ))}
                            </div>
                        </Section>
                    </div>
                )}
            </div>

            <Divider style={{ marginBottom: 16 }} />

            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                <Button
                    style={{ flex: 1 }}
                    onClick={() => runSummary(channelId, options, props.onClose)}
                    disabled={busy || !apiKey}
                >
                    {mainLabel}
                </Button>
                {collecting && <Button variant="dangerSecondary" onClick={cancelCollection}>Cancel</Button>}
            </div>
            {collecting && (
                <Paragraph style={muted}>Stay in this channel until collection finishes.</Paragraph>
            )}
        </Modal>
    );
}
