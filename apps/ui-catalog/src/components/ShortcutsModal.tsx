import {
	CatalogDialog as Dialog,
	CatalogDialogContent as DialogContent,
	CatalogDialogDescription as DialogDescription,
	CatalogDialogHeader as DialogHeader,
	CatalogDialogTitle as DialogTitle,
} from "./CatalogDialog.tsx";

interface ShortcutsModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

const SHORTCUTS: readonly { keys: string; action: string }[] = [
	{ keys: "← / →", action: "Previous / Next step in flow" },
	{ keys: "J / K", action: "Next / Previous screen" },
	{ keys: "D / W", action: "Switch between Tolaria Desktop and Tolaria Web" },
	{
		keys: "1 / 2 / 3 / 4",
		action: "Switch view: Flows / Screens / Components / Recent",
	},
	{ keys: "I", action: "Toggle live Inspect drawer (controls & event log)" },
	{ keys: "T", action: "Toggle live frame between Light and Dark" },
	{ keys: "/", action: "Focus search filter" },
	{ keys: "?", action: "Show or hide this shortcuts guide" },
];

export function ShortcutsModal({ open, onOpenChange }: ShortcutsModalProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Keyboard Shortcuts</DialogTitle>
					<DialogDescription>
						Step through interactive flows, switch platforms, and inspect live
						components quickly.
					</DialogDescription>
				</DialogHeader>
				<ul className="divide-y divide-[var(--border-subtle)] text-xs">
					{SHORTCUTS.map((item) => (
						<li
							key={item.keys}
							className="flex items-center justify-between py-2"
						>
							<span className="text-[var(--text-secondary)]">
								{item.action}
							</span>
							<kbd className="catalog-mono rounded border border-[var(--border-default)] bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]">
								{item.keys}
							</kbd>
						</li>
					))}
				</ul>
			</DialogContent>
		</Dialog>
	);
}
