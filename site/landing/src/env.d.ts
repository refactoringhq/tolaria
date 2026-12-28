/** true in the tolaria.md build (`vite build --mode tolaria-md`), false in the preview build. Set in vite.config.ts. */
declare const __TOLARIA_MD__: boolean

/** Links to the pages about the hosted version, as [text, address]; empty while ../hosted/switch.ts keeps them off the site. */
declare const __HOSTED_HEADER__: [string, string][]
declare const __HOSTED_FOOTER__: [string, string][]
