/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import type { RenderModalProps } from "@vencord/discord-types";
import { Modal, Parser } from "@webpack/common";
import type { ReactNode } from "react";

import { parseTopic } from "../core/prompt";
import { showToast, Toasts } from "./compat";

const topicStyle = {
    marginTop: 16,
    marginBottom: 8,
    padding: "6px 10px",
    backgroundColor: "var(--brand-500)",
    borderRadius: 4,
    color: "#fff",
    fontSize: 13,
    fontWeight: 700
} as const;

const lineStyle = { fontSize: 14, lineHeight: 1.5, color: "var(--text-normal)" } as const;

function renderSummary(summary: string): ReactNode[] {
    return summary.split("\n").map(line => line.trim()).filter(Boolean).map((line, i) => {
        const topic = parseTopic(line);
        if (topic !== null) return <div key={i} style={{ ...topicStyle, marginTop: i === 0 ? 0 : 16 }}>■ {topic}</div>;
        if (line.startsWith("- ")) {
            return (
                <div key={i} style={{ ...lineStyle, display: "flex", gap: 8, marginBottom: 4 }}>
                    <span style={{ color: "var(--text-muted)", flexShrink: 0 }}>•</span>
                    <div>{Parser.parse(line.slice(2))}</div>
                </div>
            );
        }
        return <div key={i} style={{ ...lineStyle, marginBottom: 6 }}>{Parser.parse(line)}</div>;
    });
}

export function SummaryResultModal({ summary, messageCount, createdAt, ...props }: RenderModalProps & { summary: string; messageCount: number; createdAt: number; }) {
    const copy = () => {
        navigator.clipboard.writeText(`Summary (${messageCount} messages)\n${summary}`)
            .then(() => showToast("Copied to clipboard!", Toasts.Type.SUCCESS))
            .catch(() => showToast("Could not copy to the clipboard.", Toasts.Type.FAILURE));
    };

    return (
        <Modal {...props} title="Summary Result">
            <Paragraph style={{ marginBottom: 12, color: "var(--text-muted)" }}>
                Summarized from {messageCount} messages at {new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
            </Paragraph>
            <div style={{ padding: 16, backgroundColor: "var(--background-secondary)", borderRadius: 8, maxHeight: 450, overflowY: "auto", marginBottom: 16 }}>
                {renderSummary(summary)}
            </div>
            <Button variant="secondary" onClick={copy}>Copy to Clipboard</Button>
        </Modal>
    );
}
