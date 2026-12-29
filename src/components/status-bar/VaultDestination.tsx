import { Cloud, HardDrive } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { type AppLocale, translate } from "../../lib/i18n";
import { isTauri, mockInvoke } from "../../mock-tauri";

const providers = new Map([
	["github.com", "GitHub"],
	["codeberg.org", "Codeberg"],
	["gitlab.com", "GitLab"],
	["bitbucket.org", "Bitbucket"],
]);

function useVaultHost(path: string) {
	const [host, setHost] = useState<string | null>();
	useEffect(() => {
		const desktop = isTauri();
		if (!desktop && !window.__mockHandlers?.vault_git_host) return;
		const read = desktop ? invoke : mockInvoke;
		let active = true;
		read<string | null>("vault_git_host", { vaultPath: path })
			.then((value) => {
				if (active) setHost(value);
			})
			.catch(() => {
				/* An unreadable repository is not necessarily local. */
			});
		return () => {
			active = false;
		};
	}, [path]);
	return host;
}

export function VaultDestination({
	path,
	locale,
}: {
	path: string;
	locale: AppLocale;
}) {
	const host = useVaultHost(path);
	if (host === undefined && !isTauri()) return null;
	const Icon = host ? Cloud : HardDrive;
	const label = host
		? (providers.get(host) ?? host)
		: translate(locale, "mobile.vaults.localOnly");
	return (
		<span className="flex h-4 min-w-0 items-center gap-1 text-xs text-muted-foreground">
			{host !== undefined && (
				<>
					<Icon aria-hidden="true" className="size-3 shrink-0" />
					<span className="truncate">{label}</span>
				</>
			)}
		</span>
	);
}
