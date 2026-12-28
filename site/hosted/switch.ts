import process from "node:process";

/**
 * Publishes the website's pages about the hosted version: pricing, terms and privacy.
 *
 * `false`: the public site has neither the pages nor a link to them. `true`: both are there after
 * the next deploy of the site. What has to be ready before: `docs/ARCHITECTURE.md`, "Pages about
 * the hosted version".
 */
const PUBLISH_HOSTED_PAGES: boolean = false;

/** `pnpm site:preview` asks for the pages on this computer; the build for the public site doesn't listen to it. */
const isPreview = process.env.PREVIEW_HOSTED_PAGES === "1";

export const hostedPagesOn = PUBLISH_HOSTED_PAGES || isPreview;
