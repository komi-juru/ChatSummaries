/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Heading as FormTitle } from "@components/Heading";
import { TextInput, useEffect, useState } from "@webpack/common";

import { generateSummary } from "../core/api";
import { DEFAULT_MODEL, settings } from "../settings";

export function GeminiModelInput({ setValue }: { setValue: (val: string) => void }) {
    const { apiModel } = settings.use(["apiModel"]);

    return (
        <section style={{ marginBottom: "20px" }}>
            <FormTitle>Model</FormTitle>
            <TextInput
                value={apiModel}
                onChange={(val: string) => {
                    settings.store.apiModel = val;
                    setValue(val);
                }}
                placeholder="Model ID"
            />
        </section>
    );
}

export function ApiKeyInput({ setValue }: { setValue: (val: string) => void }) {
    const { apiKey, apiModel } = settings.use(["apiKey", "apiModel"]);
    const [show, setShow] = useState(false);
    const [validating, setValidating] = useState(false);
    const [status, setStatus] = useState<"idle"|"success"|"error">("idle");
    const [errorMsg, setErrorMsg] = useState("");

    useEffect(() => setStatus("idle"), [apiModel]);

    const handleValidate = async () => {
        if (!apiKey) return;
        setValidating(true);
        setStatus("idle");
        try {
            await generateSummary(apiModel?.trim() || DEFAULT_MODEL, apiKey, "Reply with OK.");
            setStatus("success");
            setErrorMsg("");
        } catch (e) {
            setStatus("error");
            setErrorMsg((e as Error)?.message || "Invalid API Key");
        } finally {
            setValidating(false);
        }
    };

    return (
        <section style={{ marginBottom: "20px" }}>
            <FormTitle>Gemini API Key</FormTitle>
            <div style={{ marginTop: "8px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                        <TextInput
                            type={show ? "text" : "password"}
                            value={apiKey}
                            onChange={(val: string) => {
                                settings.store.apiKey = val;
                                setValue(val);
                                setStatus("idle");
                            }}
                            placeholder="Enter API Key..."
                        />
                    </div>
                    <Button size="small" variant="secondary" onClick={() => setShow(!show)} style={{ height: "40px", minWidth: "80px", padding: "0 16px" }}>
                        {show ? "Hide" : "Show"}
                    </Button>
                    <Button
                        size="small"
                        variant={status === "success" ? "positive" : status === "error" ? "dangerPrimary" : "primary"}
                        onClick={handleValidate}
                        disabled={validating || !apiKey}
                        style={{ height: "40px", minWidth: "80px", padding: "0 16px" }}
                    >
                        {validating ? "Testing..." : status === "success" ? "Valid!" : status === "error" ? "Failed" : "Test Key"}
                    </Button>
                </div>
                {status === "error" && <div style={{ marginTop: "8px", color: "var(--text-danger)" }}>{errorMsg}</div>}
                {status === "success" && <div style={{ marginTop: "8px", color: "var(--text-positive)" }}>Key verified.</div>}
            </div>
        </section>
    );
}
