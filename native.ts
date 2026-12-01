/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IpcMainInvokeEvent } from "electron";

const GEMINI_TIMEOUT_MS = 120_000; // also used for the other AI providers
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

/** Chat Completions endpoints are user configurable, so only plain HTTPS URLs without credentials are accepted. */
function chatEndpoint(value: unknown): string | null {
    if (typeof value !== "string" || value.length > 2048) return null;
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}

export async function chatGenerate(_: IpcMainInvokeEvent, endpoint: string, apiKey: string, payload: string): Promise<NativeResponse> {
    const url = chatEndpoint(endpoint);
    if (!url) return { ok: false, status: 0, error: "API endpoint must be an https:// URL" };
    if (typeof apiKey !== "string" || !apiKey || typeof payload !== "string") return { ok: false, status: 0, error: "Invalid request" };
    try {
        const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
            body: payload,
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

export async function webhookGuildId(_: IpcMainInvokeEvent, url: string): Promise<string | null> {
    if (!WEBHOOK_URL.test(url.trim())) return null;
    try {
        const res = await fetch(url.trim(), { signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS) });
        if (!res.ok) return null;
        const data = await res.json() as { guild_id?: unknown; };
        return typeof data.guild_id === "string" ? data.guild_id : null;
    } catch {
        return null;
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
