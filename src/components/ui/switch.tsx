import type * as React from "react";

import { cn } from "@/lib/utils";

interface SwitchProps extends Omit<React.ComponentProps<"button">, "onChange"> {
	checked?: boolean;
	onCheckedChange?: (checked: boolean) => void;
	touchTarget?: boolean;
}

function touchTargetTrackClasses(touchTarget: boolean, checked: boolean) {
	if (!touchTarget) return "";
	return cn(
		"[html[data-touch-input]_&]:!h-[44px] [html[data-touch-input]_&]:!w-[44px] [html[data-touch-input]_&]:!bg-transparent [html[data-touch-input]_&]:!p-1 [html[data-touch-input]_&]:before:absolute [html[data-touch-input]_&]:before:left-1 [html[data-touch-input]_&]:before:top-1/2 [html[data-touch-input]_&]:before:h-5 [html[data-touch-input]_&]:before:w-9 [html[data-touch-input]_&]:before:-translate-y-1/2 [html[data-touch-input]_&]:before:rounded-full [html[data-touch-input]_&]:before:bg-input [html[data-touch-input]_&]:before:content-[''] [html[data-touch-input]_&]:before:transition-colors",
		checked && "[html[data-touch-input]_&]:before:!bg-primary",
	);
}

function touchTargetThumbClasses(touchTarget: boolean) {
	return touchTarget
		? "[html[data-touch-input]_&]:relative [html[data-touch-input]_&]:z-10"
		: "";
}

function Switch({
	checked = false,
	className,
	onCheckedChange,
	onClick,
	touchTarget = false,
	type = "button",
	...props
}: SwitchProps) {
	return (
		<button
			data-slot="switch"
			role="switch"
			aria-checked={checked}
			type={type}
			className={cn(
				"peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-focus-halo focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
				checked ? "bg-primary" : "bg-input",
				touchTargetTrackClasses(touchTarget, checked),
				className,
			)}
			onClick={(event) => {
				onClick?.(event);
				if (!event.defaultPrevented) onCheckedChange?.(!checked);
			}}
			{...props}
		>
			<span
				data-slot="switch-thumb"
				className={cn(
					"pointer-events-none block size-4 rounded-full bg-background transition-transform",
					touchTargetThumbClasses(touchTarget),
					checked ? "translate-x-4" : "translate-x-0",
				)}
			/>
		</button>
	);
}

export { Switch };
