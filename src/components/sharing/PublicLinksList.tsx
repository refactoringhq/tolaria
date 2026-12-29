import { DotsThree, Link } from "@phosphor-icons/react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSharing } from "../../hooks/useSharing";
import { type AppLocale, translate } from "../../lib/i18n";
import type { ShareLink } from "../../lib/sharing/shareLinksApi";
import { openExternalUrl } from "../../utils/url";
import { RoleSelect } from "./RoleSelect";
import { ShareLinkStatus } from "./ShareLinkStatus";
import { ShareRow } from "./ShareRow";
import { noteName } from "./shareView";
import {
	type ShareLinkActions,
	useShareLinkActions,
} from "./useShareLinkActions";

/** A public link and what its note is called. */
interface NamedLink {
	link: ShareLink;
	name: string;
}

interface PublicLinkProps extends NamedLink {
	actions: ShareLinkActions;
	locale: AppLocale;
}

function byName(links: readonly ShareLink[]): NamedLink[] {
	return links
		.map((link) => ({ link, name: link.title || noteName(link.scope) }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

function PublicLinkMenu({ link, name, actions, locale }: PublicLinkProps) {
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					disabled={actions.busy}
					aria-label={translate(locale, "sharing.links.menu", { name })}
					data-testid="public-link-menu"
				>
					<DotsThree weight="bold" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuItem
					onSelect={() => void actions.copy(link)}
					data-testid="public-link-copy"
				>
					{translate(locale, "sharing.link.copy")}
				</DropdownMenuItem>
				<DropdownMenuItem
					onSelect={() => void openExternalUrl(link.url)}
					data-testid="public-link-open"
				>
					{translate(locale, "sharing.links.open")}
				</DropdownMenuItem>
				<DropdownMenuItem
					variant="destructive"
					onSelect={() => void actions.turnOff(link)}
					data-testid="public-link-turn-off"
				>
					{translate(locale, "sharing.links.turnOff")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function PublicLinkRow(props: PublicLinkProps) {
	const { link, name, actions, locale } = props;
	return (
		<ShareRow
			name={name}
			detail={translate(locale, "sharing.link.title")}
			testId="public-link"
		>
			<RoleSelect
				value={link.role}
				onChange={(role) =>
					void actions.set({ path: link.scope, title: name, role })
				}
				label={translate(locale, "sharing.links.roleLabel", { name })}
				disabled={actions.busy}
				testId="public-link-role"
				locale={locale}
			/>
			<PublicLinkMenu {...props} />
		</ShareRow>
	);
}

/** The notes of the vault that anyone with their link can open, and a way to end that (TOL-674). */
export function PublicLinksList({ locale }: { locale: AppLocale }) {
	const { links } = useSharing();
	const actions = useShareLinkActions(locale);
	const id = useId();
	return (
		<section
			className="flex flex-col gap-2 border-t border-border pt-3"
			aria-labelledby={id}
			data-testid="public-links"
		>
			<div className="flex items-center gap-2">
				<Link
					size={14}
					aria-hidden="true"
					className="shrink-0 text-muted-foreground"
				/>
				<h3 id={id} className="m-0 text-xs font-medium text-foreground">
					{translate(locale, "sharing.links.title")}
				</h3>
			</div>
			{links.length === 0 ? (
				<p className="m-0 text-xs text-muted-foreground">
					{translate(locale, "sharing.links.empty")}
				</p>
			) : (
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{byName(links).map((named) => (
						<PublicLinkRow
							key={named.link.id}
							{...named}
							actions={actions}
							locale={locale}
						/>
					))}
				</ul>
			)}
			<ShareLinkStatus feedback={actions.feedback} />
		</section>
	);
}
