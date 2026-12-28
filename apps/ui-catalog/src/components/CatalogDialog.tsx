import { X } from "@phosphor-icons/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function CatalogDialog(
	props: ComponentProps<typeof DialogPrimitive.Root>,
) {
	return <DialogPrimitive.Root {...props} />;
}

export function CatalogDialogContent({
	className,
	children,
	...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
	return (
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--surface-overlay)] backdrop-blur-[1px]" />
			<DialogPrimitive.Content
				className={cn(
					"fixed left-1/2 top-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border border-[var(--border-dialog)] bg-[var(--surface-dialog)] p-6 text-[var(--text-primary)] shadow-lg outline-none",
					className,
				)}
				{...props}
			>
				{children}
				<DialogPrimitive.Close
					aria-label="Close dialog"
					className="absolute right-4 top-4 rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)] cursor-pointer"
				>
					<X size={16} />
				</DialogPrimitive.Close>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	);
}

export function CatalogDialogHeader({
	className,
	...props
}: ComponentProps<"div">) {
	return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function CatalogDialogFooter({
	className,
	...props
}: ComponentProps<"div">) {
	return (
		<div
			className={cn("flex flex-row justify-end gap-2 pt-2", className)}
			{...props}
		/>
	);
}

export function CatalogDialogTitle({
	className,
	...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
	return (
		<DialogPrimitive.Title
			className={cn(
				"text-base font-semibold leading-none text-[var(--text-heading)]",
				className,
			)}
			{...props}
		/>
	);
}

export function CatalogDialogDescription({
	className,
	...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
	return (
		<DialogPrimitive.Description
			className={cn("text-xs text-[var(--text-secondary)]", className)}
			{...props}
		/>
	);
}
