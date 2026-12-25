import { useCallback, useMemo } from "react";
import { Platform, Vibration } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import {
	runOnJS,
	type SharedValue,
	useAnimatedStyle,
	useDerivedValue,
	useSharedValue,
	withDelay,
	withTiming,
} from "react-native-reanimated";
import { logMobileMotionEvent } from "../../qa/mobileMotionFrameLog";
import {
	mobileMotionGeometryCaptureActive,
	stopMobileMotionGeometryCapture,
} from "../../qa/mobileMotionFrameProbe";
import {
	fullSwipeNoteAction,
	type MobileNoteSwipeAction,
	mobileNoteSwipeAndroidThreshold,
	mobileNoteSwipeThreshold,
} from "./mobileNoteSwipe";

const revealHoldMs =
	process.env.NODE_ENV === "development"
		? Math.max(
				0,
				Number(process.env.EXPO_PUBLIC_TOLARIA_MOTION_REVEAL_HOLD_MS ?? 0),
			)
		: 0;

type SwipeableNoteRowMotionOptions = {
	exitProgress: SharedValue<number>;
	noteId: string;
	onDismissing: (dismissing: boolean) => void;
	perform: (action: MobileNoteSwipeAction | "delete") => void;
	primarySwipeAction?: "archive" | "organize";
};

export function useSwipeableNoteRowMotion(
	options: SwipeableNoteRowMotionOptions,
) {
	const values = useSwipeableNoteRowValues();
	const fullSwipeThreshold = getFullSwipeThreshold();
	const { commitSwipeAction, logFullReveal } = useSwipeableNoteRowCallbacks({
		noteId: options.noteId,
		perform: options.perform,
		primarySwipeAction: options.primarySwipeAction,
		width: values.width,
	});
	const fullSwipe = useSwipeableNoteRowGesture({
		callbacks: { commitSwipeAction, logFullReveal },
		exitProgress: options.exitProgress,
		fullSwipeThreshold,
		onDismissing: options.onDismissing,
		primarySwipeAction: options.primarySwipeAction,
		values,
	});
	const { childOffsetStyle, visualTranslation } = useSwipeableNoteRowOffsets({
		fullSwipeExitOffset: values.fullSwipeExitOffset,
		heldFullSwipeOffset: values.heldFullSwipeOffset,
		holdingFullSwipeOffset: values.holdingFullSwipeOffset,
		swipeTranslation: values.swipeTranslation,
	});
	return {
		...values,
		childOffsetStyle,
		fullSwipe,
		visualTranslation,
	};
}

function useSwipeableNoteRowValues() {
	return {
		width: useSharedValue(0),
		gestureTranslation: useSharedValue(0),
		swipeTranslation: useSharedValue(0),
		heldFullSwipeOffset: useSharedValue(0),
		holdingFullSwipeOffset: useSharedValue(false),
		fullSwipeExitOffset: useSharedValue(0),
		committed: useSharedValue(false),
		hapticPlayed: useSharedValue(false),
		loggedFullReveal: useSharedValue(false),
	};
}

function getFullSwipeThreshold() {
	return Platform.OS === "android"
		? mobileNoteSwipeAndroidThreshold
		: mobileNoteSwipeThreshold;
}

function useSwipeableNoteRowGesture({
	callbacks,
	exitProgress,
	fullSwipeThreshold,
	onDismissing,
	primarySwipeAction,
	values,
}: {
	callbacks: ReturnType<typeof useSwipeableNoteRowCallbacks>;
	exitProgress: SharedValue<number>;
	fullSwipeThreshold: number;
	onDismissing: (dismissing: boolean) => void;
	primarySwipeAction?: "archive" | "organize";
	values: ReturnType<typeof useSwipeableNoteRowValues>;
}) {
	return useFullSwipeCommitGesture({
		...values,
		geometryCapture: mobileMotionGeometryCaptureActive,
		exitProgress,
		fullSwipeThreshold,
		primarySwipeAction,
		onDismissing,
		...callbacks,
	});
}

function useSwipeableNoteRowOffsets({
	fullSwipeExitOffset,
	heldFullSwipeOffset,
	holdingFullSwipeOffset,
	swipeTranslation,
}: {
	fullSwipeExitOffset: SharedValue<number>;
	heldFullSwipeOffset: SharedValue<number>;
	holdingFullSwipeOffset: SharedValue<boolean>;
	swipeTranslation: SharedValue<number>;
}) {
	const visualTranslation = useDerivedValue(() =>
		holdingFullSwipeOffset.get()
			? heldFullSwipeOffset.get() + fullSwipeExitOffset.get()
			: swipeTranslation.get(),
	);
	const childOffsetStyle = useAnimatedStyle(() => ({
		transform: [
			{
				translateX: visualTranslation.get() - swipeTranslation.get(),
			},
		],
	}));
	return { childOffsetStyle, visualTranslation };
}

function useSwipeableNoteRowCallbacks({
	noteId,
	perform,
	primarySwipeAction,
	width,
}: {
	noteId: string;
	perform: (action: MobileNoteSwipeAction | "delete") => void;
	primarySwipeAction?: "archive" | "organize";
	width: SharedValue<number>;
}) {
	const commitSwipeAction = useCallback(
		(action: MobileNoteSwipeAction) => {
			logMobileMotionEvent("swipe-action-commit", {
				action,
				noteId,
				rowWidth: width.get(),
			});
			perform(action);
		},
		[noteId, perform, width],
	);
	const logFullReveal = useCallback(() => {
		if (primarySwipeAction !== "organize") return;
		const rowWidth = width.get();
		logMobileMotionEvent("organize-swipe-full-reveal", {
			action: "organize",
			actionWidth: rowWidth,
			checkOnly: true,
			noteId,
			rowWidth,
			secondaryActionsVisible: false,
		});
	}, [noteId, primarySwipeAction, width]);
	return { commitSwipeAction, logFullReveal };
}

type FullSwipeGestureConfig = {
	committed: SharedValue<boolean>;
	fullSwipeExitOffset: SharedValue<number>;
	exitProgress: SharedValue<number>;
	geometryCapture: SharedValue<boolean>;
	gestureTranslation: SharedValue<number>;
	hapticPlayed: SharedValue<boolean>;
	heldFullSwipeOffset: SharedValue<number>;
	holdingFullSwipeOffset: SharedValue<boolean>;
	loggedFullReveal: SharedValue<boolean>;
	primarySwipeAction?: "archive" | "organize";
	fullSwipeThreshold: number;
	onDismissing: (dismissing: boolean) => void;
	logFullReveal: () => void;
	commitSwipeAction: (action: MobileNoteSwipeAction) => void;
	swipeTranslation: SharedValue<number>;
	width: SharedValue<number>;
};

function useFullSwipeCommitGesture(config: FullSwipeGestureConfig) {
	const {
		committed,
		fullSwipeExitOffset,
		exitProgress,
		geometryCapture,
		gestureTranslation,
		hapticPlayed,
		heldFullSwipeOffset,
		holdingFullSwipeOffset,
		loggedFullReveal,
		primarySwipeAction,
		fullSwipeThreshold,
		onDismissing,
		logFullReveal,
		commitSwipeAction,
		swipeTranslation,
		width,
	} = config;
	return useMemo(() => {
		const commitIfNeeded = (translationX: number) => {
			"worklet";
			const action = fullSwipeNoteAction(
				translationX,
				width.get(),
				primarySwipeAction,
				fullSwipeThreshold,
			);
			if (!action || committed.get()) return;
			committed.set(true);
			geometryCapture.set(true);
			if (!loggedFullReveal.get()) {
				loggedFullReveal.set(true);
				runOnJS(logFullReveal)();
			}
			runOnJS(onDismissing)(true);
			const currentOffset = swipeTranslation.get();
			heldFullSwipeOffset.set(currentOffset);
			holdingFullSwipeOffset.set(true);
			const exitAnimation = withTiming(
				-width.get() - currentOffset,
				{ duration: 120 },
				(exited) => {
					if (!exited) return;
					const collapse = withTiming(1, { duration: 180 }, (collapsed) => {
						if (collapsed) {
							runOnJS(stopMobileMotionGeometryCapture)();
							runOnJS(commitSwipeAction)(action);
						}
					});
					exitProgress.set(withDelay(revealHoldMs, collapse));
				},
			);
			fullSwipeExitOffset.set(exitAnimation);
		};
		return Gesture.Pan()
			.activeOffsetX(-16)
			.failOffsetX(16)
			.failOffsetY([-12, 12])
			.onStart(() => {
				if (committed.get() && exitProgress.get() < 1) return;
				committed.set(false);
				gestureTranslation.set(0);
				holdingFullSwipeOffset.set(false);
				fullSwipeExitOffset.set(0);
				exitProgress.set(0);
				geometryCapture.set(false);
				hapticPlayed.set(false);
				loggedFullReveal.set(false);
			})
			.onUpdate((event) => {
				if (committed.get()) return;
				gestureTranslation.set(event.translationX);
				const action = fullSwipeNoteAction(
					event.translationX,
					width.get(),
					primarySwipeAction,
					fullSwipeThreshold,
				);
				if (action && !hapticPlayed.get()) {
					hapticPlayed.set(true);
					runOnJS(emitSwipeHaptic)();
				}
				if (
					width.get() > 0 &&
					event.translationX <= -width.get() &&
					!loggedFullReveal.get()
				) {
					loggedFullReveal.set(true);
					runOnJS(logFullReveal)();
				}
			})
			.onEnd((event) => {
				"worklet";
				commitIfNeeded(event.translationX);
			})
			.onFinalize(() => {
				"worklet";
				commitIfNeeded(gestureTranslation.get());
			});
	}, [
		committed,
		commitSwipeAction,
		fullSwipeExitOffset,
		exitProgress,
		geometryCapture,
		gestureTranslation,
		hapticPlayed,
		heldFullSwipeOffset,
		holdingFullSwipeOffset,
		logFullReveal,
		loggedFullReveal,
		onDismissing,
		primarySwipeAction,
		fullSwipeThreshold,
		swipeTranslation,
		width,
	]);
}

function emitSwipeHaptic() {
	Vibration.vibrate(10);
}
