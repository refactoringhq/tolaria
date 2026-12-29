import { describe, expect, it } from "vitest";
import { BoundedMap } from "../src/boundedMap.ts";

describe("a map with a limit", () => {
	it("drops what was put in first", () => {
		const map = new BoundedMap<number>(2);
		map.set("a", 1).set("b", 2).set("c", 3);
		expect([...map.keys()]).toEqual(["b", "c"]);
	});

	it("keeps what was put in again", () => {
		const map = new BoundedMap<number>(2);
		map.set("a", 1).set("b", 2).set("a", 3).set("c", 4);
		expect([...map]).toEqual([
			["a", 3],
			["c", 4],
		]);
	});

	it("counts entries by their weight", () => {
		const map = new BoundedMap<string>(5, ({ length }) => length);
		map.set("a", "xx").set("b", "xx").set("c", "x");
		expect([...map.keys()]).toEqual(["a", "b", "c"]);
		map.set("d", "xxx");
		expect([...map.keys()]).toEqual(["c", "d"]);
	});

	it("knows the weight of what was replaced or taken out", () => {
		const map = new BoundedMap<string>(5, ({ length }) => length);
		map.set("a", "xxxx").set("a", "x").set("b", "xxxx");
		expect([...map.keys()]).toEqual(["a", "b"]);
		map.delete("b");
		map.delete("never there");
		map.set("c", "xxxx");
		expect([...map.keys()]).toEqual(["a", "c"]);
	});

	it("doesn’t keep what is heavier than everything it may have", () => {
		const map = new BoundedMap<string>(5, ({ length }) => length);
		map.set("a", "x").set("b", "xxxxxx");
		expect(map.size).toBe(0);
		map.set("c", "xxxxx");
		expect([...map.keys()]).toEqual(["c"]);
	});
});
