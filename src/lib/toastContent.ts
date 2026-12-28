/** What a longer toast can lead to, such as taking back what was just done. */
export interface ToastAction {
	label: string;
	run: () => void;
}

/** A sentence to read, or to act on: it stays longer than a short confirmation. */
export interface ToastMessage {
	text: string;
	action?: ToastAction;
}

export type ToastContent = string | ToastMessage;
