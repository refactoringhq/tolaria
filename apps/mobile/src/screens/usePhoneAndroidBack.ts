import { useEffect, useLayoutEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";
import {
	dismissTopMobileModal,
	mobileModalOpen,
} from "../workspace/useMobileModalDismiss";
import { type PhoneBackStep, phoneBackStep } from "./phoneBackNavigation";
import type { PhoneWorkspaceState } from "./phoneWorkspaceTransitions";

export type PhoneBackHandlers = {
	phoneState: PhoneWorkspaceState;
	previousNote: () => void;
	showEditor: () => void;
	showList: () => void;
	wikilinkHistoryLength: number;
};

export function handlePhoneBack(handlers: PhoneBackHandlers): boolean {
	const step = phoneBackStep({
		modalOpen: mobileModalOpen(),
		phoneState: handlers.phoneState,
		wikilinkHistoryLength: handlers.wikilinkHistoryLength,
	});
	return runPhoneBackStep(step, handlers);
}

function runPhoneBackStep(step: PhoneBackStep, handlers: PhoneBackHandlers) {
	switch (step) {
		case "exit":
			return false;
		case "closeModal":
			return dismissTopMobileModal();
		case "showEditor":
			handlers.showEditor();
			break;
		case "previousNote":
			handlers.previousNote();
			break;
		case "showList":
			handlers.showList();
			break;
	}
	return true;
}

// One handler for the phone workspace; overlays that register later stay on top.
export function usePhoneAndroidBack(handlers: PhoneBackHandlers) {
	const latest = useRef(handlers);
	useLayoutEffect(() => {
		latest.current = handlers;
	});
	useEffect(() => {
		if (Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener("hardwareBackPress", () =>
			handlePhoneBack(latest.current),
		);
		return () => subscription.remove();
	}, []);
}
