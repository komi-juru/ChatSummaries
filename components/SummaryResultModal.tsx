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

import { displayNameForUserId } from "../core/discord";
import { mentionsToNames } from "../core/people";
import { isSegmentHeader, parseTopic } from "../core/prompt";
import type { SavedSummary } from "../store";
import { cl, toast } from "./ui";

/** Each 🕒 segment gets its own block, separated by space and a divider. */
function renderSummary(summary: string, channelId: string): ReactNode[] {
    // With the channel, mentions show server nicknames and open the user's profile when clicked.
    const parse = (text: string) => Parser.parse(text, true, { channelId });
    const nameOf = (id: string) => displayNameForUserId(channelId, id);
    let previous: "start" | "segment" | "topic" | "text" = "start";
    return summary.split("\n").map(line => line.trim()).filter(Boolean).map((line, i) => {
        if (isSegmentHeader(line)) {
            const first = previous === "start";
            previous = "segment";
            return <div key={i} className={cl("segment", !first && "segment-next")}>{line}</div>;
        }
        const topic = parseTopic(line);
        if (topic !== null) {
            const afterText = previous === "text";
            previous = "topic";
            return <div key={i} className={cl("topic", afterText && "topic-next")}>■ {mentionsToNames(topic, nameOf)}</div>;
        }
        previous = "text";
        if (line.startsWith("- ")) {
            return (
                <div key={i} className={cl("line", "bullet")}>
                    <span className={cl("bullet-dot")}>•</span>
                    <div>{parse(line.slice(2))}</div>
                </div>
            );
        }
        return <div key={i} className={cl("line")}>{parse(line)}</div>;
    });
}

export function SummaryResultModal({ channelId, summary, messageCount, createdAt, ...props }: RenderModalProps & SavedSummary) {
    const copy = () => {
        const text = mentionsToNames(summary, id => displayNameForUserId(channelId, id));
        navigator.clipboard.writeText(`Summary (${messageCount} messages)\n${text}`)
            .then(() => toast("Copied to clipboard!", "success"))
            .catch(() => toast("Could not copy to the clipboard.", "critical"));
    };

    return (
        <Modal {...props} title="Summary Result">
            <Paragraph className={cl("result-meta")}>
                Summarized from {messageCount} messages at {new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
            </Paragraph>
            <div className={cl("result")}>
                {renderSummary(summary, channelId)}
            </div>
            <Button variant="secondary" onClick={copy}>Copy to Clipboard</Button>
        </Modal>
    );
}
