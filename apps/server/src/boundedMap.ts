/** A map that drops what was put in first when it outgrows its limit. */
export class BoundedMap<V> extends Map<string, V> {
	private readonly limit: number;

	constructor(limit: number) {
		super();
		this.limit = limit;
	}

	override set(key: string, value: V): this {
		this.delete(key);
		super.set(key, value);
		const [oldest] = this.keys();
		if (this.size > this.limit && oldest !== undefined) this.delete(oldest);
		return this;
	}
}
