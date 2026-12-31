import { CaretDown, Cube } from "@phosphor-icons/react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

interface VaultMenuTriggerProps extends ComponentProps<typeof Button> {
	vaultLabel: string;
}

/** The open vault's name in the sidebar's header; it opens the vault menu. */
export function VaultMenuTrigger({
	vaultLabel,
	...button
}: VaultMenuTriggerProps) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="sm"
			className="h-9 min-w-0 flex-1 justify-start gap-2 rounded-xl text-sidebar-foreground"
			style={{ paddingInlineStart: 12, paddingInlineEnd: 8 }}
			data-testid="status-vault-trigger"
			{...button}
		>
			<Cube size={16} className="shrink-0" />
			<span className="truncate font-semibold">{vaultLabel}</span>
			<CaretDown size={12} className="shrink-0 text-muted-foreground" />
		</Button>
	);
}
