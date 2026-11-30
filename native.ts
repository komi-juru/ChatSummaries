/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IpcMainInvokeEvent } from "electron";

const GEMINI_TIMEOUT_MS = 120_000;
const WEBHOOK_TIMEOUT_MS = 30_000;
const WEBHOOK_URL = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+(?:\?\S*)?$/;

export interface NativeResponse {
    ok: boolean;
    status: number;
    data?: any;
    error?: string;
}

function describeFailure(error: any, timeoutMs: number): string {
    return error?.name === "TimeoutError" ? `Request timed out after ${timeoutMs / 1000} seconds` : String(error?.message ?? error);
}

export async function geminiGenerate(_: IpcMainInvokeEvent, model: string, apiKey: string, prompt: string): Promise<NativeResponse> {
    try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            // The key goes in a header so it never appears in URLs or request logs.
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
            signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS)
        });
        const text = await res.text();
        let data: any = null;
        try { data = JSON.parse(text); } catch { /* non-JSON error page */ }
        return { ok: res.ok, status: res.status, data, error: data ? undefined : text.slice(0, 200) };
    } catch (e) {
        return { ok: false, status: 0, error: describeFailure(e, GEMINI_TIMEOUT_MS) };
    }
}

export async function postWebhook(_: IpcMainInvokeEvent, url: string, payload: unknown): Promise<NativeResponse> {
    // Only Discord webhooks: the chat summary must never be sent anywhere else by a mistyped setting.
    if (!WEBHOOK_URL.test(url.trim())) return { ok: false, status: 0, error: "Not a Discord webhook URL" };
    try {
        const res = await fetch(url.trim(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
        });
        return { ok: res.ok, status: res.status };
    } catch (e) {
        return { ok: false, status: 0, error: describeFailure(e, WEBHOOK_TIMEOUT_MS) };
    }
}
