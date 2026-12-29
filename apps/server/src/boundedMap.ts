/** A map that drops what was put in first when it outgrows its limit. */
export class BoundedMap<V> extends Map<string, V> {
	private readonly limit: number;
	private readonly sizeOf: (value: V) => number;
	private total = 0;

	/** The limit counts entries, or whatever `sizeOf` says each one of them counts. */
	constructor(limit: number, sizeOf: (value: V) => number = () => 1) {
		super();
		this.limit = limit;
		this.sizeOf = sizeOf;
	}

	override set(key: string, value: V): this {
		this.delete(key);
		super.set(key, value);
		this.total += this.sizeOf(value);
		for (const oldest of this.keys()) {
			if (this.total <= this.limit) break;
			this.delete(oldest);
		}
		return this;
	}

	override delete(key: string): boolean {
		const value = this.get(key);
		if (value !== undefined) this.total -= this.sizeOf(value);
		return super.delete(key);
	}
}
