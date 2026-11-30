/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button as NativeButton } from "@components/Button";
import { Divider } from "@components/Divider";
import { Heading } from "@components/Heading";
import { Text } from "@components/Text";
import { showToast as nativeShowToast } from "@webpack/common";
import type { CSSProperties, ReactNode } from "react";

const buttonSize = (size: unknown) => size === "small" ? "small" : undefined;

function ButtonComponent({ color, look, size, children, ...props }: { color?: string; look?: string; size?: string; children?: ReactNode; } & Record<string, unknown>) {
    const variant = color === "red" ? "dangerPrimary" : look === "outlined" ? "secondary" : "primary";
    return <NativeButton {...props} size={buttonSize(size)} variant={variant}>{children}</NativeButton>;
}

export const Button = Object.assign(ButtonComponent, {
    Sizes: { ICON: "small", SMALL: "small", MEDIUM: "medium" },
    Colors: { PRIMARY: "primary", BRAND: "brand", GREEN: "green", RED: "red" },
    Looks: { FILLED: "filled", OUTLINED: "outlined" }
});

export const Forms = {
    FormSection: ({ children, ...props }: { children?: ReactNode; style?: CSSProperties; }) => <section {...props}>{children}</section>,
    FormTitle: ({ children, ...props }: { children?: ReactNode; style?: CSSProperties; tag?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6"; }) => <Heading {...props}>{children}</Heading>,
    FormText: ({ children, ...props }: { children?: ReactNode; style?: CSSProperties; type?: string; }) => <Text {...props}>{children}</Text>,
    FormDivider: Divider
};

export const Toasts = { Type: { SUCCESS: "success", FAILURE: "critical", MESSAGE: "message" } };

export function showToast(text: string, type?: string) {
    nativeShowToast({ text, variant: type === Toasts.Type.FAILURE ? "critical" : type === Toasts.Type.SUCCESS ? "success" : undefined });
}
