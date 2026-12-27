import {
	CheckCircle,
	Clock,
	Desktop,
	EnvelopeSimple,
	Globe,
	Sparkle,
	WarningCircle,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import {
	type CaptureSource,
	type DiffStatus,
	SOURCE_LABELS,
} from "../../scenarios/schema.ts";

interface SourceStyle {
	bg: string;
	text: string;
	icon: ReactNode;
}

const SOURCE_STYLES: Record<CaptureSource, SourceStyle> = {
	"desktop-app": {
		bg: "bg-[var(--accent-blue-light)]",
		text: "text-[var(--accent-blue-text)]",
		icon: <Desktop size={12} weight="bold" />,
	},
	"desktop-native": {
		bg: "bg-[var(--accent-blue-light)]",
		text: "text-[var(--accent-blue-text)]",
		icon: <Desktop size={12} weight="fill" />,
	},
	"web-app": {
		bg: "bg-[var(--accent-teal-light)]",
		text: "text-[var(--accent-teal-text)]",
		icon: <Globe size={12} weight="bold" />,
	},
	"web-cloud": {
		bg: "bg-[var(--accent-purple-light)]",
		text: "text-[var(--accent-purple-text)]",
		icon: <Sparkle size={12} weight="bold" />,
	},
	"web-email": {
		bg: "bg-[var(--accent-orange-light)]",
		text: "text-[var(--accent-orange-text)]",
		icon: <EnvelopeSimple size={12} weight="bold" />,
	},
	"web-site": {
		bg: "bg-[var(--accent-green-light)]",
		text: "text-[var(--accent-green-text)]",
		icon: <Globe size={12} weight="regular" />,
	},
	external: {
		bg: "bg-[var(--accent-yellow-light)]",
		text: "text-[var(--accent-yellow-text)]",
		icon: <WarningCircle size={12} weight="bold" />,
	},
	planned: {
		bg: "bg-[var(--state-hover)]",
		text: "text-[var(--text-secondary)]",
		icon: <Clock size={12} weight="bold" />,
	},
};

export function SourcePill({ source }: { source: CaptureSource }) {
	const style = SOURCE_STYLES[source];
	return (
		<span
			className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ${style.bg} ${style.text}`}
		>
			{style.icon}
			<span>{SOURCE_LABELS[source]}</span>
		</span>
	);
}

export function DiffStatusPill({
	status,
	diffRatio,
}: {
	status: DiffStatus;
	diffRatio: number;
}) {
	if (status === "changed") {
		const pct = (diffRatio * 100).toFixed(diffRatio < 0.01 ? 2 : 1);
		return (
			<span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-[var(--accent-red-light)] px-2 py-0.5 text-[11px] font-medium leading-4 text-[var(--accent-red-text)]">
				<span className="size-1.5 rounded-full bg-[var(--accent-red)]" />
				<span>Changed {pct}%</span>
			</span>
		);
	}
	if (status === "new") {
		return (
			<span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-[var(--accent-blue-light)] px-2 py-0.5 text-[11px] font-medium leading-4 text-[var(--accent-blue-text)]">
				<span className="size-1.5 rounded-full bg-[var(--accent-blue)]" />
				<span>New capture</span>
			</span>
		);
	}
	if (status === "unchanged") {
		return (
			<span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-[var(--accent-green-light)] px-2 py-0.5 text-[11px] font-medium leading-4 text-[var(--accent-green-text)]">
				<CheckCircle size={12} weight="fill" />
				<span>Reviewed</span>
			</span>
		);
	}
	return null;
}

export function TolariaMark({ size = 20 }: { size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			aria-hidden="true"
		>
			<path
				d="M12 2.2C8.4 7.1 5.2 10.7 5.2 14.6a6.8 6.8 0 1 0 13.6 0c0-3.9-3.2-7.5-6.8-12.4Z"
				fill="var(--accent-blue)"
			/>
			<path
				d="M9.4 15.2a2.9 2.9 0 0 0 2.8 2.8"
				stroke="var(--text-on-fill)"
				strokeWidth="1.75"
				strokeLinecap="round"
			/>
		</svg>
	);
}
