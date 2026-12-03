/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { useEffect, useState } from "@webpack/common";

import type { CollectWait } from "./core/collect";
import type { ChatMessage } from "./core/messages";

export type Phase = "idle" | "collecting" | "summarizing";

export interface SummaryStatus {
    phase: Phase;
    /** Messages collected so far while collecting. */
    collected: number;
    /** What collection is waiting for, while collecting. */
    wait?: CollectWait;
}

let status: SummaryStatus = { phase: "idle", collected: 0 };
const listeners = new Set<() => void>();

export function getStatus() {
    return status;
}

export function setStatus(next: Partial<SummaryStatus>) {
    status = { ...status, ...next };
    listeners.forEach(listener => listener());
}

export function useSummaryStatus(): SummaryStatus {
    const [current, setCurrent] = useState(status);
    useEffect(() => {
        const listener = () => setCurrent(status);
        listeners.add(listener);
        listener();
        return () => void listeners.delete(listener);
    }, []);
    return current;
}

/** Messages kept after a failed summary so Retry does not have to scroll through the channel again. */
export interface FailedRun {
    messages: ChatMessage[];
    collectedAt: number;
    mode: CollectMode;
    rangeHours: number;
    error: string;
}

export const failedRuns = new Map<string, FailedRun>();

/** The latest summary of each channel, so a closed result can be opened again without re-collecting. */
export interface SavedSummary {
    channelId: string;
    /** People appear as `<@id>` mentions. */
    summary: string;
    messageCount: number;
    createdAt: number;
}

export const lastSummaries = new Map<string, SavedSummary>();

export type CollectMode = "time" | "count";
/** "time": one block per time segment; "topics": the whole log grouped by topic. */
export type SummaryFormat = "time" | "topics";

/** Dashboard choices, kept while Discord is open so reopening the dashboard restores them. */
export const dashboardOptions = {
    mode: "count" as CollectMode,
    rangeHours: 24,
    messageCount: 500,
    format: "topics" as SummaryFormat,
    oneTimePrompt: "",
    keepFormat: true,
    autoSaveTxt: false,
    includeBots: false,
    showAdvanced: false,
    authorIds: new Set<string>()
};

export type DashboardOptions = typeof dashboardOptions;
