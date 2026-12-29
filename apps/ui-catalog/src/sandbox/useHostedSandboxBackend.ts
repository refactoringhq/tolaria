import { useEffect, useState } from "react";
import { refreshAccount } from "@/lib/account/accountStore";
import { refreshSharing } from "@/lib/sharing/sharingStore";
import {
	installVirtualHostedBackend,
	type VirtualBackendOptions,
} from "./virtualBackend.ts";

/**
 * Installs the in-frame Virtual Hosted Backend for a given options preset and
 * waits for Tolaria's real account and sharing stores to hydrate from it.
 */
export function useHostedSandboxBackend(
	options: VirtualBackendOptions,
): boolean {
	const serialized = JSON.stringify(options);
	const [readyKey, setReadyKey] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		const parsed = JSON.parse(serialized) as VirtualBackendOptions;
		const teardown = installVirtualHostedBackend(parsed);
		void Promise.all([refreshAccount(), refreshSharing()]).then(() => {
			if (!cancelled) setReadyKey(serialized);
		});
		return () => {
			cancelled = true;
			teardown();
		};
	}, [serialized]);

	return readyKey === serialized;
}
