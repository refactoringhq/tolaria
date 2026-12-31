import {
	type ComponentProps,
	type ReactNode,
	useCallback,
	useRef,
	useState,
} from "react";
import { View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Swipeable, {
	type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
	type SharedValue,
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import { useMobileAnalytics } from "../../analytics/useMobileAnalytics";
import { useMobileMotionFrameProbe } from "../../qa/mobileMotionFrameProbe";
import { useMobileColors } from "../../ui/theme/useMobileTheme";
import type { MobileNote } from "../../workspace/mobileWorkspaceModel";
import { MobileListMotion } from "./MobileListMotion.internal";
import { MobileNoteSwipeActions } from "./MobileNoteSwipeActions";
import type { MobileNoteSwipeAction } from "./mobileNoteSwipe";
import { useSwipeableNoteRowMotion } from "./mobileSwipeableNoteRowMotion";

export { MobileListMotion } from "./MobileListMotion.internal";

export type MobileNoteRowActions = {
	onArchive: (noteIds: string[], archived: boolean) => void;
	onDelete: (noteIds: string[]) => void;
	onOrganize: (noteIds: string[]) => void;
	onToggleFavorite: (noteId: string) => void;
	primarySwipeAction?: "archive" | "organize";
};

type Props = {
	actions?: MobileNoteRowActions;
	children: ReactNode;
	disabled?: boolean;
	note: MobileNote;
};

type SwipeActionProps = ComponentProps<typeof MobileNoteSwipeActions>;

export function MobileSwipeableNoteRow(props: Props) {
	const exitProgress = useSharedValue(0);
	const rowHeight = useSharedValue(0);
	const [dismissing, setDismissing] = useState(false);
	const row =
		!props.actions || props.disabled ? (
			props.children
		) : (
			<SwipeableNoteRow
				{...props}
				actions={props.actions}
				exitProgress={exitProgress}
				onDismissing={setDismissing}
			/>
		);
	return (
		<MobileListMotion
			disableLayoutTransition={dismissing}
			exitProgress={props.actions && !props.disabled ? exitProgress : undefined}
			motionProbeId={props.note.id}
			rowHeight={rowHeight}
			variant="row"
		>
			{row}
		</MobileListMotion>
	);
}

function useSwipeableNoteActions(
	actions: MobileNoteRowActions,
	note: MobileNote,
) {
	const analytics = useMobileAnalytics();
	const swipeable = useRef<SwipeableMethods>(null);
	const perform = useCallback(
		(action: MobileNoteSwipeAction | "delete") => {
			performSwipeAction({
				action,
				actions,
				noteId: note.id,
				archived: note.archived ?? false,
				swipeable: swipeable.current,
			});
			analytics.capture({ name: "mobile_note_swipe_used", action });
		},
		[actions, analytics, note.id, note.archived],
	);
	return { perform, swipeable };
}

function performSwipeAction({
	action,
	archived,
	actions,
	noteId,
	swipeable,
}: {
	action: MobileNoteSwipeAction | "delete";
	archived: boolean;
	actions: MobileNoteRowActions;
	noteId: string;
	swipeable: SwipeableMethods | null;
}) {
	switch (action) {
		case "favorite":
			swipeable?.close();
			actions.onToggleFavorite(noteId);
			break;
		case "archive":
			actions.onArchive([noteId], !archived);
			break;
		case "organize":
			actions.onOrganize([noteId]);
			break;
		case "delete":
			actions.onDelete([noteId]);
			break;
	}
}

function SwipeableNoteRow({
	actions,
	children,
	note,
	exitProgress,
	onDismissing,
}: Props & {
	actions: MobileNoteRowActions;
	exitProgress: SharedValue<number>;
	onDismissing: (dismissing: boolean) => void;
}) {
	const mobileColors = useMobileColors();
	const { perform, swipeable } = useSwipeableNoteActions(actions, note);
	const rowMotion = useSwipeableNoteRowMotion({
		exitProgress,
		noteId: note.id,
		onDismissing,
		perform,
		primarySwipeAction: actions.primarySwipeAction,
	});
	const actionProps: SwipeActionProps = {
		archived: note.archived,
		favorite: note.favorite,
		noteId: note.id,
		onArchive: () => perform("archive"),
		onDelete: () => perform("delete"),
		onFavorite: () => perform("favorite"),
		onOrganize: () => perform("organize"),
		primarySwipeAction: actions.primarySwipeAction,
		translation: rowMotion.visualTranslation,
		width: rowMotion.width,
	};
	return (
		<SwipeableRowSurface
			actionProps={actionProps}
			childOffsetStyle={rowMotion.childOffsetStyle}
			children={children}
			fullSwipe={rowMotion.fullSwipe}
			gestureTranslation={rowMotion.gestureTranslation}
			mobileCardColor={mobileColors.card}
			noteId={note.id}
			swipeable={swipeable}
			swipeTranslation={rowMotion.swipeTranslation}
			visualTranslation={rowMotion.visualTranslation}
			width={rowMotion.width}
		/>
	);
}

function SwipeableRowSurface({
	actionProps,
	childOffsetStyle,
	children,
	fullSwipe,
	gestureTranslation,
	mobileCardColor,
	noteId,
	swipeable,
	swipeTranslation,
	visualTranslation,
	width,
}: {
	actionProps: SwipeActionProps;
	childOffsetStyle: ComponentProps<typeof Animated.View>["style"];
	children: ReactNode;
	fullSwipe: ReturnType<typeof useSwipeableNoteRowMotion>["fullSwipe"];
	gestureTranslation: SharedValue<number>;
	mobileCardColor: string;
	noteId: string;
	swipeable: { current: SwipeableMethods | null };
	swipeTranslation: SharedValue<number>;
	visualTranslation: SharedValue<number>;
	width: SharedValue<number>;
}) {
	return (
		<GestureDetector gesture={fullSwipe}>
			<View onLayout={(event) => width.set(event.nativeEvent.layout.width)}>
				<Swipeable
					ref={swipeable}
					enableTrackpadTwoFingerGesture={false}
					friction={1}
					overshootFriction={1}
					dragOffsetFromLeftEdge={Number.MAX_SAFE_INTEGER}
					overshootLeft={false}
					overshootRight={false}
					simultaneousWithExternalGesture={fullSwipe}
					renderRightActions={(_, translation) => (
						<SwipeableRowActions
							actionProps={actionProps}
							gestureTranslation={gestureTranslation}
							noteId={noteId}
							swipeTranslation={swipeTranslation}
							translation={translation}
							visualTranslation={visualTranslation}
						/>
					)}
				>
					{/* The card colour lives on the offset view, not on Swipeable's
					    container: after a full swipe that container is still springing
					    and would paint a strip over the green action. */}
					<Animated.View
						style={[{ backgroundColor: mobileCardColor }, childOffsetStyle]}
					>
						{children}
					</Animated.View>
				</Swipeable>
			</View>
		</GestureDetector>
	);
}

function SwipeableRowActions({
	actionProps,
	gestureTranslation,
	noteId,
	swipeTranslation,
	translation,
	visualTranslation,
}: {
	actionProps: SwipeActionProps;
	gestureTranslation: SharedValue<number>;
	noteId: string;
	swipeTranslation: SharedValue<number>;
	translation: SharedValue<number>;
	visualTranslation: SharedValue<number>;
}) {
	// The card renders at Swipeable's live offset plus our held-offset
	// correction (visual minus the synced swipe offset). Size the actions from
	// that same sum so they fill exactly what the card reveals, even while
	// Swipeable's release spring is still settling after a commit.
	const renderedTranslation = useDerivedValue(
		() => translation.get() + visualTranslation.get() - swipeTranslation.get(),
	);
	return (
		<>
			<MobileNoteSwipeActions
				{...actionProps}
				translation={renderedTranslation}
			/>
			<SwipeTranslationMotionProbe
				gestureTranslation={gestureTranslation}
				noteId={noteId}
				swipeTranslation={swipeTranslation}
				translation={translation}
				visualTranslation={visualTranslation}
			/>
		</>
	);
}

function SwipeTranslationMotionProbe({
	noteId,
	translation,
	gestureTranslation,
	swipeTranslation,
	visualTranslation,
}: {
	noteId: string;
	translation: SharedValue<number>;
	gestureTranslation: SharedValue<number>;
	swipeTranslation: SharedValue<number>;
	visualTranslation: SharedValue<number>;
}) {
	useAnimatedReaction(
		() => translation.get(),
		(value) => swipeTranslation.set(value),
		[swipeTranslation],
	);
	useMobileMotionFrameProbe(`organize-swipe.${noteId}`, visualTranslation);
	useMobileMotionFrameProbe(
		`organize-swipe-gesture.${noteId}`,
		gestureTranslation,
	);
	return null;
}
