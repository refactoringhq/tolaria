import { HOSTED_APP } from "./plans.ts";
import { hostedPagesOn } from "./switch.ts";

export interface SiteLink {
	text: string;
	link: string;
	/** VitePress opens links to other sites in a new tab, with an arrow, unless told otherwise. */
	target?: "_self";
	noIcon?: true;
}

const ifOn = <Item>(items: Item[]) => (hostedPagesOn ? items : []);

/** What the website's header gets for the hosted version, on the landing page and in the docs. */
export const HEADER_LINKS = ifOn<SiteLink>([
	{ text: "Pricing", link: "/pricing" },
	{
		text: "Log in",
		link: `${HOSTED_APP}/login`,
		target: "_self",
		noIcon: true,
	},
]);

/**
 * Room for the two links in the docs' header, as an entry for the pages' `<head>`: in windows below
 * 1200 px, the number of stars and the search shortcut give way.
 */
export const HEADER_STYLE = ifOn<[string, Record<string, string>, string]>([
	[
		"style",
		{},
		`@media (min-width: 768px) and (max-width: 1199px) {
	.VPNav .tl-star span, .VPNav .DocSearch-Button-Keys { display: none; }
	.VPNav .VPNavBarMenuLink, .VPNav .VPNavBarMenuGroup .button { padding-inline: 8px; }
}`,
	],
]);

/** What the footer gets. `/privacy` is taken: it is the mobile app's policy. */
export const FOOTER_LINKS = ifOn<SiteLink>([
	{ text: "Terms", link: "/terms" },
	{ text: "Privacy Policy", link: "/hosted-privacy" },
]);
