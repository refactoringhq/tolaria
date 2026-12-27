export interface AccessJwtConfig {
	teamDomain: string;
	audience: string;
	fetchImpl?: typeof fetch;
	nowSeconds?: number;
}

interface JwtHeader {
	alg?: string;
	kid?: string;
}

interface JwtClaims {
	aud?: string | string[];
	iss?: string;
	exp?: number;
	nbf?: number;
}

interface JwksResponse {
	keys?: Array<JsonWebKey & { kid?: string }>;
}

interface ParsedJwt {
	header: JwtHeader;
	claims: JwtClaims;
	signingInput: string;
	signature: Uint8Array;
}

interface ClaimCheckInput {
	claims: JwtClaims;
	expectedIssuer: string;
	expectedAudience: string;
	nowSeconds: number;
}

interface SignatureCheckInput {
	jwk: JsonWebKey;
	signingInput: string;
	signature: Uint8Array;
}

const JWKS_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map<
	string,
	{ fetchedAt: number; keys: Array<JsonWebKey & { kid?: string }> }
>();

function decodeBase64Url(segment: string): Uint8Array {
	const padded = segment.replace(/-/gu, "+").replace(/_/gu, "/");
	const mod = padded.length % 4;
	const full = mod === 0 ? padded : padded + "=".repeat(4 - mod);
	const binary = atob(full);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) {
		out[i] = binary.charCodeAt(i);
	}
	return out;
}

function parseJsonSegment<T>(segment: string): T | null {
	try {
		const text = new TextDecoder().decode(decodeBase64Url(segment));
		return JSON.parse(text) as T;
	} catch {
		return null;
	}
}

function tryDecodeBase64Url(segment: string): Uint8Array | null {
	try {
		return decodeBase64Url(segment);
	} catch {
		return null;
	}
}

function parseRs256Jwt(token: string): ParsedJwt | null {
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	const [headerSeg, payloadSeg, sigSeg] = parts;
	const header = parseJsonSegment<JwtHeader>(headerSeg);
	const claims = parseJsonSegment<JwtClaims>(payloadSeg);
	if (!header || !claims) return null;
	if (header.alg !== "RS256") return null;
	const signature = tryDecodeBase64Url(sigSeg);
	if (!signature) return null;
	return {
		header,
		claims,
		signingInput: `${headerSeg}.${payloadSeg}`,
		signature,
	};
}

function normalizeTeamOrigin(
	config: Pick<AccessJwtConfig, "teamDomain">,
): string {
	const stripped = config.teamDomain
		.trim()
		.replace(/^https?:\/\//u, "")
		.replace(/\/+$/u, "");
	return `https://${stripped}`;
}

function audienceMatches(
	input: Pick<ClaimCheckInput, "claims" | "expectedAudience">,
): boolean {
	const { aud } = input.claims;
	if (typeof aud === "string") return aud === input.expectedAudience;
	if (Array.isArray(aud)) return aud.includes(input.expectedAudience);
	return false;
}

function claimsAreValid(input: ClaimCheckInput): boolean {
	const { claims, expectedIssuer, nowSeconds } = input;
	if (claims.iss !== expectedIssuer) return false;
	if (!audienceMatches(input)) return false;
	if (typeof claims.exp !== "number" || claims.exp <= nowSeconds) return false;
	if (typeof claims.nbf === "number" && claims.nbf > nowSeconds + 60) {
		return false;
	}
	return true;
}

async function loadJwksKeys(params: {
	issuerOrigin: string;
	fetchImpl?: typeof fetch;
}): Promise<Array<JsonWebKey & { kid?: string }>> {
	const cached = jwksCache.get(params.issuerOrigin);
	const now = Date.now();
	if (cached && now - cached.fetchedAt < JWKS_TTL_MS) {
		return cached.keys;
	}
	const url = `${params.issuerOrigin}/cdn-cgi/access/certs`;
	const customFetch = params.fetchImpl;
	try {
		const res = customFetch ? await customFetch(url) : await fetch(url);
		if (!res.ok) return [];
		const body = (await res.json()) as JwksResponse;
		const keys = Array.isArray(body.keys) ? body.keys : [];
		jwksCache.set(params.issuerOrigin, { fetchedAt: now, keys });
		return keys;
	} catch {
		return [];
	}
}

async function verifyRs256Signature(
	input: SignatureCheckInput,
): Promise<boolean> {
	try {
		const key = await crypto.subtle.importKey(
			"jwk",
			input.jwk,
			{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
			false,
			["verify"],
		);
		const data = new TextEncoder().encode(input.signingInput);
		return await crypto.subtle.verify(
			"RSASSA-PKCS1-v1_5",
			key,
			input.signature as BufferSource,
			data as BufferSource,
		);
	} catch {
		return false;
	}
}

export function clearJwksCache(): void {
	jwksCache.clear();
}

export async function verifyCloudflareAccessJwt(
	token: string,
	config: AccessJwtConfig,
): Promise<boolean> {
	const parsed = parseRs256Jwt(token);
	if (!parsed) return false;

	const issuerOrigin = normalizeTeamOrigin(config);
	const nowSeconds = config.nowSeconds ?? Math.floor(Date.now() / 1000);
	const validClaims = claimsAreValid({
		claims: parsed.claims,
		expectedIssuer: issuerOrigin,
		expectedAudience: config.audience,
		nowSeconds,
	});
	if (!validClaims) return false;

	const keys = await loadJwksKeys({
		issuerOrigin,
		fetchImpl: config.fetchImpl,
	});
	const candidates = parsed.header.kid
		? keys.filter((k) => k.kid === parsed.header.kid)
		: keys;

	for (const candidate of candidates) {
		const ok = await verifyRs256Signature({
			jwk: candidate,
			signingInput: parsed.signingInput,
			signature: parsed.signature,
		});
		if (ok) return true;
	}
	return false;
}
