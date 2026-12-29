import Graph from "graphology";
import { describe, expect, it } from "vitest";
import { DIM_EDGE_OPACITY, emphasisTarget } from "./graphEmphasis";
import { EmphasisAnimator, type FrameScheduler } from "./graphEmphasisAnimator";

/** Frames that only run when the test flushes them. */
function heldFrames(): FrameScheduler {
	return { request: () => 0, cancel: () => undefined, now: () => 0 };
}

type GraphUpdate = { hints?: { attributes?: string[] } };

function touches(update: GraphUpdate, fields: string[]): boolean {
	return (
		update.hints?.attributes?.some((field) => fields.includes(field)) ?? false
	);
}

/**
 * Mirrors how Sigma 4 reacts to graph events: notes and links added since the last render are not
 * indexed yet, and a bulk attribute update that skips indexation repaints only indexed items.
 */
function sigmaIndexer(graph: Graph) {
	const indexed = { node: new Set<string>(), edge: new Set<string>() };
	const repaint = (kind: "node" | "edge", keys: string[]) => {
		for (const key of keys) {
			if (!indexed[kind].has(key))
				throw new Error(`Sigma: ${kind} "${key}" can't be repaint`);
		}
	};
	graph.on("eachNodeAttributesUpdated", (update: GraphUpdate) => {
		if (
			update.hints?.attributes &&
			!touches(update, ["x", "y", "zIndex", "type"])
		)
			repaint("node", graph.nodes());
	});
	graph.on("eachEdgeAttributesUpdated", (update: GraphUpdate) => {
		if (!touches(update, ["zIndex", "type"])) repaint("edge", graph.edges());
	});
	const render = () => {
		indexed.node = new Set(graph.nodes());
		indexed.edge = new Set(graph.edges());
	};
	render();
	return { render };
}

function linkedNotes(separator: string) {
	const [alpha, beta, gamma] = ["Alpha", "Beta", "Gamma"].map(
		(title) => `vault${separator}notes${separator}${title}.md`,
	);
	const graph = new Graph({ type: "undirected" });
	graph.addNode(alpha);
	graph.addNode(beta);
	graph.addEdgeWithKey(`${alpha}->${beta}`, alpha, beta);
	return { graph, alpha, beta, gamma };
}

describe.each([
	["Windows separators", "\\"],
	["forward slashes", "/"],
])("graph emphasis while links change (%s)", (_label, separator) => {
	it("changes the emphasis before Sigma has drawn a newly added link", () => {
		const { graph, alpha, beta, gamma } = linkedNotes(separator);
		const sigma = sigmaIndexer(graph);
		graph.addNode(gamma);
		graph.addEdgeWithKey(`${alpha}->${gamma}`, alpha, gamma);

		const animator = new EmphasisAnimator(graph, heldFrames());
		expect(() =>
			animator.animateTo(emphasisTarget(new Set([alpha, beta]), alpha), true),
		).not.toThrow();
		sigma.render();

		expect(graph.order).toBe(3);
		expect(graph.edges()).toEqual([`${alpha}->${beta}`, `${alpha}->${gamma}`]);
		expect(graph.getEdgeAttribute(`${alpha}->${beta}`, "fade")).toBe(1);
		expect(graph.getEdgeAttribute(`${alpha}->${gamma}`, "fade")).toBeCloseTo(
			DIM_EDGE_OPACITY,
		);
	});

	it("brings a filtered-out note and its link back without a repaint error", () => {
		const { graph, alpha, beta, gamma } = linkedNotes(separator);
		graph.addNode(gamma);
		graph.addEdgeWithKey(`${alpha}->${gamma}`, alpha, gamma);
		const sigma = sigmaIndexer(graph);
		graph.dropNode(gamma);
		sigma.render();
		graph.addNode(gamma);
		graph.addEdgeWithKey(`${alpha}->${gamma}`, alpha, gamma);

		const animator = new EmphasisAnimator(graph, heldFrames());
		expect(() =>
			animator.animateTo(emphasisTarget(new Set([beta]), beta), true),
		).not.toThrow();

		expect(graph.order).toBe(3);
		expect(graph.size).toBe(2);
	});
});
