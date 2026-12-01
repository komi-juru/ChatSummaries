/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import ErrorBoundary from "@components/ErrorBoundary";
import definePlugin from "@utils/types";
import { findComponentByCodeLazy } from "@webpack";
import { openModal, SelectedChannelStore, useStateFromStores } from "@webpack/common";

import { showToast, Toasts } from "./components/compat";
import { HourglassIcon, SummaryIcon } from "./components/Icons";
import { SummaryDashboardModal } from "./components/SummaryDashboardModal";
import { settings } from "./settings";
import { useSummaryStatus } from "./store";

const HeaderBarIcon = findComponentByCodeLazy(".HEADER_BAR_BADGE_BOTTOM,", 'position:"bottom"');

const SummaryHeaderButton = ErrorBoundary.wrap(function SummaryHeaderButton() {
    const channelId = useStateFromStores([SelectedChannelStore], () => SelectedChannelStore.getChannelId());
    const { phase } = useSummaryStatus();
    const busy = phase !== "idle";

    const open = () => {
        if (busy) return showToast(phase === "collecting" ? "Collecting messages. Please wait..." : "Generating a summary. Please wait...", Toasts.Type.MESSAGE);
        if (channelId) openModal(props => <SummaryDashboardModal {...props} channelId={channelId} />);
    };

    return (
        <HeaderBarIcon
            onClick={open}
            tooltip={phase === "collecting" ? "Collecting messages..." : busy ? "Generating summary..." : "Summarize"}
            icon={busy ? HourglassIcon : SummaryIcon}
        />
    );
}, { noop: true });

export default definePlugin({
    name: "ChatSummaries",
    description: "AI chat summarization",
    authors: [{ name: "komi-juru", id: 682762388143210549n }],
    settings,

    patches: [
        {
            find: '?"BACK_FORWARD_NAVIGATION":',
            replacement: {
                // Goes after AlwaysTranslate's button when both are installed, whichever is patched first.
                match: /(trailing:.{0,50}?\i\.Fragment,\{children:\[(?:[^,]{0,80}?\.renderTranslateButton\(\),)?)/,
                replace: "$1$self.renderSummaryButton(),"
            }
        }
    ],

    renderSummaryButton() {
        return <SummaryHeaderButton />;
    }
});
