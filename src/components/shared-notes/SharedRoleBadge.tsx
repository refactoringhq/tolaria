import { Badge } from "@/components/ui/badge";
import { useVaultAccess } from "../../hooks/useVaultAccess";
import { type AppLocale, translate } from "../../lib/i18n";
import { canWritePath } from "../../lib/sharing/vaultAccess";
import { ownRoleKey } from "./sharedRows";

interface SharedRoleBadgeProps {
	notePath: string;
	locale: AppLocale;
}

/** What someone may do with a note that was shared with them, as soon as the server has said so. */
export function SharedRoleBadge({ notePath, locale }: SharedRoleBadgeProps) {
	const access = useVaultAccess();
	if (access.kind !== "shared") return null;
	const role = canWritePath(access, notePath) ? "editor" : "viewer";
	return (
		<Badge
			variant="secondary"
			className="shrink-0"
			data-testid="shared-role-badge"
		>
			{translate(locale, ownRoleKey(role))}
		</Badge>
	);
}
