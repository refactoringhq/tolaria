import git from "isomorphic-git";
import {
	trackedExecutablePaths,
	withExecutableModes,
} from "./gitExecutableModes";
import { scanChangedPaths } from "./gitSelectiveStagingScan";
import type { GitVaultContext } from "./gitVault";

/** Fresh-byte verification; true only when working tree, index and HEAD all match. */
export async function stageVerifiedGitChanges(context: GitVaultContext) {
	const scan = await scanChangedPaths(context);
	if (!scan) {
		const staging = withExecutableModes(
			context,
			await trackedExecutablePaths(context),
		);
		await git.add({ ...staging, filepath: ".", parallel: false });
		return false;
	}
	const staging = withExecutableModes(context, scan.executable);
	// Arrays passed to git.add run concurrently even with parallel:false.
	for (const filepath of scan.files)
		await git.add({ ...staging, filepath, parallel: false });
	return scan.clean;
}
