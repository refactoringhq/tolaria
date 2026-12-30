import { ArrowSquareOut, type Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

const MENU_ROW_CLASS =
	"h-auto w-full justify-start gap-2 rounded-sm px-2 py-1.5 text-sm font-normal text-foreground hover:bg-[var(--hover)] [html[data-touch-input]_&]:min-h-[44px]";

/** Width and padding of the web's sidebar menus, as the desktop's vault menu has them. */
export const WEB_MENU_CLASS = "w-60 p-1.5";

interface WebMenuRowProps {
	icon: Icon;
	label: string;
	/** Shown at the end of the row, muted: a kind or a state. */
	detail?: ReactNode;
	/** The row opens another page. */
	leaves?: boolean;
	/** The row is what the menu is about, such as the open vault. */
	current?: boolean;
	onSelect: () => void;
	testId: string;
}

/** One row of the web's vault and account menus. */
export function WebMenuRow({
	icon: RowIcon,
	label,
	detail,
	leaves = false,
	current = false,
	onSelect,
	testId,
}: WebMenuRowProps) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="xs"
			className={MENU_ROW_CLASS}
			aria-current={current || undefined}
			onClick={onSelect}
			data-testid={testId}
		>
			<RowIcon
				size={14}
				className={cn("shrink-0", !current && "text-muted-foreground")}
			/>
			<span className="min-w-0 truncate">{label}</span>
			{leaves && (
				<ArrowSquareOut
					size={12}
					aria-hidden
					className="shrink-0 text-muted-foreground"
				/>
			)}
			{detail && (
				<span className="ms-auto shrink-0 ps-3 text-xs text-muted-foreground">
					{detail}
				</span>
			)}
		</Button>
	);
}

interface WebMenuNoteProps {
	icon: Icon;
	label: string;
	text: string;
	testId: string;
}

/** A row that only says how something is done outside of the page. */
export function WebMenuNote({
	icon: NoteIcon,
	label,
	text,
	testId,
}: WebMenuNoteProps) {
	return (
		<div className="flex gap-2 px-2 py-1.5" data-testid={testId}>
			<NoteIcon size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
			<div className="min-w-0">
				<p className="m-0 text-sm text-foreground">{label}</p>
				<p className="m-0 text-xs text-muted-foreground">{text}</p>
			</div>
		</div>
	);
}

export function WebMenuSeparator() {
	return <Separator className="my-1" />;
}
