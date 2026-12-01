/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { SVGProps } from "react";

import { cl } from "../styles";

export function SummaryIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <svg aria-hidden="true" role="img" viewBox="0 0 24 24" width={18} height={18} fill="currentColor" {...props}>
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
        </svg>
    );
}

export function HourglassIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <div className={cl("hourglass")}>
            <svg aria-hidden="true" role="img" viewBox="0 0 24 24" width={18} height={18} fill="currentColor" {...props}>
                <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize="16">⏳</text>
            </svg>
        </div>
    );
}
