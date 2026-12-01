/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { classes } from "@utils/misc";
import type { SVGProps } from "react";

import { cl } from "./ui";

export function SummaryIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <svg aria-hidden="true" role="img" viewBox="0 0 24 24" width={18} height={18} fill="currentColor" {...props}>
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
        </svg>
    );
}

export function HourglassIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <svg aria-hidden="true" role="img" viewBox="0 0 24 24" width={18} height={18} fill="currentColor" {...props} className={classes(props.className, cl("hourglass"))}>
            <path d="M6 2v6h.01L6 8.01 10 12l-4 4 .01.01H6V22h12v-5.99h-.01L18 16l-4-4 4-3.99-.01-.01H18V2H6zm10 14.5V20H8v-3.5l4-4 4 4zm-4-5l-4-4V4h8v3.5l-4 4z" />
        </svg>
    );
}
