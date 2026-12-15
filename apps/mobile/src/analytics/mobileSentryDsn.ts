// Only a public https ingestion DSN turns crash reporting on; anything else leaves it unconfigured.
export function isMobileSentryDsn(value: string) {
	try {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			Boolean(url.username) &&
			!url.password &&
			/^\/\d+$/.test(url.pathname) &&
			!url.search &&
			!url.hash
		);
	} catch {
		return false;
	}
}
