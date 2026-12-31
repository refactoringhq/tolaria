import { attachmentImageType } from "../../../packages/protocol/src/attachmentImages.ts";
import { accessOf } from "./datedAccess.ts";
import { notFound } from "./errors.ts";
import { quoted, type Reply, unlessHeld } from "./httpIo.ts";
import type { VaultPath } from "./paths.ts";
import type { ApiRequest, Services } from "./routes.ts";

/** An SVG can have scripts in it. None of them runs, whatever way somebody opens the address. */
const NOTHING_RUNS = "sandbox; default-src 'none'; style-src 'unsafe-inline'";

/** Whether this is about an image that the access doesn't cover, so that its notes have to. */
export function isAboutImageOfNotes(
	{ access }: ApiRequest,
	path: VaultPath,
): boolean {
	return attachmentImageType(path) !== null && !access.canRead(path);
}

/**
 * An image for somebody who was given single notes (protocol 1.15). Whatever isn't open to them
 * gets the same answer as an image that doesn't exist.
 */
export async function readImageOfNotes(
	request: ApiRequest,
	{ vault, images }: Services,
	path: VaultPath,
): Promise<Reply> {
	const access = accessOf(request, vault.trail);
	const image = await images?.read(path, () => access.now());
	if (!image) throw notFound(path);
	const { bytes, etag } = image;
	const headers = {
		etag: quoted(etag),
		"content-type": attachmentImageType(path) ?? "application/octet-stream",
		"content-security-policy": NOTHING_RUNS,
	};
	return unlessHeld(
		{ headers: request.headers, etag },
		{ status: 200, headers, body: bytes },
	);
}
