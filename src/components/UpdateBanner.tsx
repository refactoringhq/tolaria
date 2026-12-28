import {
	Download,
	ArrowSquareOut as ExternalLink,
	ArrowsClockwise as RefreshCw,
	X,
} from "@phosphor-icons/react";
import { type CSSProperties, useEffect, useState } from "react";
import {
	CONTRIBUTION_ANALYTICS_EVENT,
	TOLARIA_DISCORD_INVITE_URL,
	TOLARIA_IOS_DOWNLOAD_URL,
} from "../constants/feedback";
import type { UpdateActions, UpdateStatus } from "../hooks/useUpdater";
import { restartApp } from "../hooks/useUpdater";
import { type AppLocale, translate } from "../lib/i18n";
import { trackEvent } from "../lib/telemetry";
import { openExternalUrl } from "../utils/url";
import {
	bannerStyle,
	iconStyle,
	primaryActionStyle,
} from "./announcementBarStyle";
import { Button } from "./ui/button";

const COMMUNITY_BANNER_DISMISSED_KEY = "tolaria.community-banner.dismissed";
const RELEASE_NOTES_URL = "https://tolaria.md/releases/";

interface UpdateBannerProps {
	status: UpdateStatus;
	actions: UpdateActions;
	locale?: AppLocale;
}

type VisibleUpdateStatus = Exclude<UpdateStatus, { state: "idle" }>;

function isUpdateBannerVisible(
	status: UpdateStatus,
): status is VisibleUpdateStatus {
	return status.state !== "idle";
}

const communityBannerStyle = {
	...bannerStyle,
	background: "var(--fill-success)",
	color: "var(--text-on-fill)",
	flexWrap: "wrap",
} as const;

const communityActionStyle = {
	...primaryActionStyle,
	background: "var(--text-on-fill)",
	color: "var(--fill-success-hover)",
} as const;

function readCommunityBannerDismissed(): boolean {
	try {
		return (
			window.localStorage.getItem(COMMUNITY_BANNER_DISMISSED_KEY) === "true"
		);
	} catch {
		return false;
	}
}

const dismissButtonStyle = {
	color: "var(--text-on-fill)",
	display: "flex",
	padding: 2,
} satisfies CSSProperties;

const progressTrackStyle = {
	flex: 1,
	maxWidth: 200,
	height: 4,
	background: "var(--fill-primary-hover)",
	borderRadius: 2,
	overflow: "hidden",
} satisfies CSSProperties;

const progressTextStyle = {
	fontSize: 11,
	color: "var(--text-on-fill)",
} satisfies CSSProperties;

const readyIconStyle = {
	color: "var(--text-on-fill)",
	flexShrink: 0,
} satisfies CSSProperties;

function renderAvailableContent(
	status: Extract<VisibleUpdateStatus, { state: "available" }>,
	actions: UpdateActions,
	locale: AppLocale,
) {
	return (
		<>
			<Download size={14} style={iconStyle} />
			<span>
				<strong>Tolaria {status.displayVersion}</strong>{" "}
				{translate(locale, "update.available")}
			</span>
			<Button
				type="button"
				variant="link"
				size="xs"
				data-testid="update-release-notes"
				onClick={actions.openReleaseNotes}
				style={{ color: "var(--text-on-fill)", padding: 0, height: "auto" }}
			>
				{translate(locale, "update.releaseNotes")} <ExternalLink size={11} />
			</Button>
			<Button
				type="button"
				size="xs"
				data-testid="update-now-btn"
				onClick={actions.startDownload}
				style={primaryActionStyle}
			>
				{translate(locale, "update.updateNow")}
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				data-testid="update-dismiss"
				onClick={actions.dismiss}
				style={dismissButtonStyle}
				aria-label={translate(locale, "update.dismiss")}
			>
				<X size={14} />
			</Button>
		</>
	);
}

function renderCheckingContent(locale: AppLocale) {
	return (
		<>
			<RefreshCw
				size={14}
				style={{ ...iconStyle, animation: "spin 1s linear infinite" }}
			/>
			<span>{translate(locale, "update.checking")}</span>
		</>
	);
}

function renderDownloadingContent(
	status: Extract<VisibleUpdateStatus, { state: "downloading" }>,
	locale: AppLocale,
) {
	return (
		<>
			<RefreshCw
				size={14}
				style={{ ...iconStyle, animation: "spin 1s linear infinite" }}
			/>
			<span>
				{translate(locale, "update.downloading", {
					version: status.displayVersion,
				})}
			</span>
			<div style={progressTrackStyle}>
				<div
					data-testid="update-progress"
					style={{
						width: `${Math.round(status.progress * 100)}%`,
						height: "100%",
						background: "var(--text-on-fill)",
						borderRadius: 2,
						transition: "width 0.2s ease",
					}}
				/>
			</div>
			<span style={progressTextStyle}>
				{Math.round(status.progress * 100)}%
			</span>
		</>
	);
}

function renderReadyContent(
	status: Extract<VisibleUpdateStatus, { state: "ready" }>,
	locale: AppLocale,
) {
	return (
		<>
			<RefreshCw size={14} style={readyIconStyle} />
			<span>
				<strong>Tolaria {status.displayVersion}</strong>{" "}
				{translate(locale, "update.readyRestart")}
			</span>
			<Button
				type="button"
				size="xs"
				data-testid="update-restart-btn"
				onClick={restartApp}
				style={{
					...primaryActionStyle,
					background: "var(--fill-success)",
					color: "var(--text-on-fill)",
				}}
			>
				{translate(locale, "update.restartNow")}
			</Button>
		</>
	);
}

function renderErrorContent(
	status: Extract<VisibleUpdateStatus, { state: "error" }>,
	actions: UpdateActions,
	locale: AppLocale,
) {
	const messageKey =
		status.kind === "package"
			? "update.error.package"
			: status.kind === "check"
				? "update.error.check"
				: "update.error.download";
	return (
		<>
			<span>{translate(locale, messageKey)}</span>
			{status.kind === "package" && (
				<Button
					type="button"
					variant="link"
					size="xs"
					onClick={() => openExternalUrl(RELEASE_NOTES_URL)}
					style={{ color: "var(--text-on-fill)", padding: 0, height: "auto" }}
				>
					{translate(locale, "update.releaseNotes")} <ExternalLink size={11} />
				</Button>
			)}
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				data-testid="update-dismiss"
				onClick={actions.dismiss}
				style={dismissButtonStyle}
				aria-label={translate(locale, "update.dismiss")}
			>
				<X size={14} />
			</Button>
		</>
	);
}

function renderBannerContent(
	status: VisibleUpdateStatus,
	actions: UpdateActions,
	locale: AppLocale,
) {
	switch (status.state) {
		case "checking":
			return renderCheckingContent(locale);
		case "available":
			return renderAvailableContent(status, actions, locale);
		case "downloading":
			return renderDownloadingContent(status, locale);
		case "ready":
			return renderReadyContent(status, locale);
		case "error":
			return renderErrorContent(status, actions, locale);
	}
}

function rememberCommunityBannerDismissed(): void {
	try {
		window.localStorage.setItem(COMMUNITY_BANNER_DISMISSED_KEY, "true");
	} catch {
		// Keep the banner dismissed for this session if storage is unavailable.
	}
}

function openCommunityPage(action: string, url: string): void {
	trackEvent(CONTRIBUTION_ANALYTICS_EVENT, {
		action,
		surface: "bottom_banner",
	});
	void openExternalUrl(url);
}

function CommunityBanner({
	locale,
	onDismiss,
}: {
	locale: AppLocale;
	onDismiss: () => void;
}) {
	return (
		<div data-testid="community-banner" style={communityBannerStyle}>
			<span>{translate(locale, "communityBanner.invite")}</span>
			<Button
				type="button"
				variant="link"
				size="xs"
				data-testid="community-banner-ios"
				onClick={() =>
					openCommunityPage("ios_download", TOLARIA_IOS_DOWNLOAD_URL)
				}
				style={{ ...communityActionStyle, marginLeft: "auto" }}
			>
				{translate(locale, "communityBanner.ios")}
			</Button>
			<Button
				type="button"
				variant="link"
				size="xs"
				onClick={() => openCommunityPage("discord", TOLARIA_DISCORD_INVITE_URL)}
				style={communityActionStyle}
			>
				{translate(locale, "communityBanner.joinCommunity")}
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				data-testid="community-banner-dismiss"
				onClick={onDismiss}
				style={dismissButtonStyle}
				aria-label={translate(locale, "communityBanner.dismiss")}
			>
				<X size={14} />
			</Button>
		</div>
	);
}

export function UpdateBanner({
	status,
	actions,
	locale = "en",
}: UpdateBannerProps) {
	const [communityDismissed, setCommunityDismissed] = useState(
		readCommunityBannerDismissed,
	);
	const updateVisible = isUpdateBannerVisible(status);
	useEffect(() => {
		const appShell = document.querySelector<HTMLElement>(".app-shell");
		const bottomOffset = communityDismissed
			? updateVisible
				? "80px"
				: "2.75rem"
			: updateVisible
				? "124px"
				: "80px";
		appShell?.style.setProperty(
			"--ai-workspace-floating-button-bottom",
			bottomOffset,
		);
	}, [communityDismissed, updateVisible]);

	const dismissCommunity = () => {
		rememberCommunityBannerDismissed();
		setCommunityDismissed(true);
	};

	return (
		<div
			data-testid="bottom-banner-stack"
			style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}
		>
			{updateVisible && (
				<div data-testid="update-banner" style={bannerStyle}>
					{renderBannerContent(status, actions, locale)}
				</div>
			)}
			{!communityDismissed && (
				<CommunityBanner locale={locale} onDismiss={dismissCommunity} />
			)}
		</div>
	);
}
