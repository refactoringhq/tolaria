import { act, render, screen, waitFor } from "@testing-library/react";
import {
	Component,
	type ReactNode,
	useCallback,
	useLayoutEffect,
	useState,
} from "react";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "../../lib/telemetry";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import type { VaultEntry } from "../../types";
import { isRecoveredBlockNoteRenderError } from "../blockNoteRenderRecovery";
import {
	MAX_VIRTUAL_LIST_RECOVERIES,
	VIRTUAL_LIST_RECOVERY_RESET_MS,
} from "../RenderRecoveryBoundary";
import { ListView } from "./NoteListViews";

vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

vi.unmock("react-virtuoso");

// More commits in a row than React's limit of 50 nested updates, like the burst of
// note-list updates after a rename reloads the vault (TOL-483).
const BURST_COMMITS = 120;

const renamedEntries = [
	makeEntry({ path: "/vault/renamed-note.md", title: "Renamed note" }),
	makeEntry({ path: "/vault/other-note.md", title: "Other note" }),
];

class AppErrorScreen extends Component<
	{ children: ReactNode },
	{ crashed: boolean }
> {
	state = { crashed: false };

	static getDerivedStateFromError() {
		return { crashed: true };
	}

	render() {
		return this.state.crashed ? (
			<p>Something went wrong</p>
		) : (
			this.props.children
		);
	}
}

function UpdatingRow({
	entry,
	onCommit,
}: {
	entry: VaultEntry;
	onCommit: () => void;
}) {
	useLayoutEffect(() => {
		onCommit();
	});
	return <span>{entry.title}</span>;
}

/** Each committed row updates the note list again until the burst ends. */
function RenamedNoteList() {
	const [commits, setCommits] = useState(0);
	const bump = useCallback(() => {
		setCommits((count) => (count < BURST_COMMITS ? count + 1 : count));
	}, []);
	const renderItem = useCallback(
		(entry: VaultEntry) => <UpdatingRow entry={entry} onCommit={bump} />,
		[bump],
	);
	return (
		<VirtuosoMockContext.Provider
			value={{ viewportHeight: 600, itemHeight: 40 }}
		>
			<ListView
				searched={[...renamedEntries]}
				query=""
				renderItem={renderItem}
			/>
			<output data-testid="commits">{commits}</output>
		</VirtuosoMockContext.Provider>
	);
}

function FailingRow({
	entry,
	shouldFail,
}: {
	entry: VaultEntry;
	shouldFail: () => boolean;
}) {
	useLayoutEffect(() => {
		if (shouldFail()) throw new Error("Maximum update depth exceeded.");
	});
	return <span>{entry.title}</span>;
}

function renderBrokenList(
	shouldFail: () => boolean,
	entries: VaultEntry[] = renamedEntries,
) {
	// Only the first row fails, so each mount counts one failure.
	const renderItem = (entry: VaultEntry) => (
		<FailingRow
			entry={entry}
			shouldFail={entry === entries[0] ? shouldFail : () => false}
		/>
	);
	return (
		<AppErrorScreen>
			<VirtuosoMockContext.Provider
				value={{ viewportHeight: 600, itemHeight: 40 }}
			>
				<ListView searched={entries} query="" renderItem={renderItem} />
				<p>Editor still open</p>
			</VirtuosoMockContext.Provider>
		</AppErrorScreen>
	);
}

describe("note list after a rename reloads the vault", () => {
	beforeEach(() => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("keeps the app open and shows the notes when the list hits an update loop", async () => {
		const recoveredErrors: boolean[] = [];
		render(
			<AppErrorScreen>
				<RenamedNoteList />
			</AppErrorScreen>,
			{
				onCaughtError: (error) => {
					recoveredErrors.push(isRecoveredBlockNoteRenderError(error, ""));
				},
			},
		);

		await waitFor(() =>
			expect(screen.getByTestId("commits")).toHaveTextContent(
				String(BURST_COMMITS),
			),
		);
		expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
		await waitFor(() =>
			expect(screen.getByText("Renamed note")).toBeInTheDocument(),
		);
		expect(screen.getByText("Other note")).toBeInTheDocument();
		expect(trackEvent).toHaveBeenCalledWith("note_list_render_recovered", {
			reason: "react_update_depth_exceeded",
			attempt: 1,
		});
		expect(
			vi
				.mocked(trackEvent)
				.mock.calls.filter(
					([eventName]) => eventName === "note_list_render_recovered",
				),
		).toHaveLength(2);
		expect(trackEvent).toHaveBeenCalledWith("note_list_render_recovered", {
			reason: "react_update_depth_exceeded",
			attempt: 2,
		});
		expect(recoveredErrors).toEqual([true, true]);
	});

	it("sends non-update-depth failures to the app error screen", async () => {
		function FailingRow() {
			throw new Error("Unrecognized note list failure");
		}
		const view = render(
			<AppErrorScreen>
				<VirtuosoMockContext.Provider
					value={{ viewportHeight: 600, itemHeight: 40 }}
				>
					<ListView
						searched={renamedEntries}
						query=""
						renderItem={() => <FailingRow />}
					/>
				</VirtuosoMockContext.Provider>
			</AppErrorScreen>,
		);

		await waitFor(() =>
			expect(screen.getByText("Something went wrong")).toBeInTheDocument(),
		);
		view.unmount();
	});

	it("stops remounting a list that keeps failing, without the error screen", async () => {
		const requestFrame = vi.spyOn(window, "requestAnimationFrame");
		const view = render(renderBrokenList(() => true));

		await waitFor(() =>
			expect(requestFrame).toHaveBeenCalledTimes(MAX_VIRTUAL_LIST_RECOVERIES),
		);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(requestFrame).toHaveBeenCalledTimes(MAX_VIRTUAL_LIST_RECOVERIES);
		expect(screen.getByText("Editor still open")).toBeInTheDocument();
		expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
		view.unmount();
	});

	it("gives a list that stayed up its remounts back", () => {
		vi.useFakeTimers({
			toFake: [
				"setTimeout",
				"clearTimeout",
				"requestAnimationFrame",
				"cancelAnimationFrame",
			],
		});
		let failuresLeft = 2;
		const failSomeMounts = () => {
			if (failuresLeft === 0) return false;
			failuresLeft -= 1;
			return true;
		};
		const view = render(renderBrokenList(failSomeMounts));
		act(() => vi.advanceTimersToNextFrame());
		act(() => vi.advanceTimersToNextFrame());
		expect(failuresLeft).toBe(0);
		expect(screen.getByText("Renamed note")).toBeInTheDocument();

		// Two of three remounts are spent; a full new burst only recovers if the budget came back.
		act(() => vi.advanceTimersByTime(VIRTUAL_LIST_RECOVERY_RESET_MS));
		failuresLeft = MAX_VIRTUAL_LIST_RECOVERIES;
		view.rerender(renderBrokenList(failSomeMounts, [...renamedEntries]));
		expect(failuresLeft).toBe(MAX_VIRTUAL_LIST_RECOVERIES - 1);
		for (let frame = 0; frame < MAX_VIRTUAL_LIST_RECOVERIES; frame++)
			act(() => vi.advanceTimersToNextFrame());
		expect(failuresLeft).toBe(0);
		expect(screen.getByText("Renamed note")).toBeInTheDocument();
		expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
	});
});
