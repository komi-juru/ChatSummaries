/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { SVGProps } from "react";

export function SummaryIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <svg aria-hidden="true" role="img" viewBox="0 0 24 24" width={18} height={18} fill="currentColor" {...props}>
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
        </svg>
    );
}

const spin = `@keyframes vc-chatsummaries-hourglass {
    0% { transform: rotate(0deg); }
    40%, 50% { transform: rotate(180deg); }
    90%, 100% { transform: rotate(360deg); }
}`;

export function HourglassIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <div style={{ animation: "vc-chatsummaries-hourglass 2s ease-in-out infinite", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <style>{spin}</style>
            <svg aria-hidden="true" role="img" viewBox="0 0 24 24" width={18} height={18} fill="currentColor" {...props}>
                <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize="16">⏳</text>
            </svg>
        </div>
    );
}
