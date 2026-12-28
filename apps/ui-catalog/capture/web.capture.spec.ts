import { test } from "@playwright/test";
import type { CatalogTheme, CatalogViewport } from "../scenarios/schema.ts";
import { captureDeletedNotes } from "./webDeletedNotesCaptures.ts";
import { captureFirstVault } from "./webFirstVaultCaptures.ts";
import { captureSessionEnd } from "./webSessionCaptures.ts";
import {
	captureInvitations,
	captureSharedNotes,
} from "./webSharingCaptures.ts";
import { WebStage } from "./webStage.ts";
import { captureSubscription } from "./webSubscriptionCaptures.ts";
import { captureWorkspace } from "./webWorkspaceCaptures.ts";

const THEMES: readonly CatalogTheme[] = ["light", "dark"];
const VIEWPORTS: readonly CatalogViewport[] = ["desktop", "tablet", "phone"];

test.describe.configure({ mode: "serial", retries: 0 });

let stage: WebStage;

test.beforeAll(async ({ baseURL }) => {
	stage = new WebStage(baseURL ?? "");
	await stage.start();
});

test.afterAll(async () => {
	await stage.stop();
});

test.afterEach(async () => {
	await stage.clear();
});

for (const theme of THEMES) {
	for (const viewport of VIEWPORTS) {
		const ctx = { viewport, theme };

		test(`captures the owner's workspace (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureWorkspace(stage, browser, request, ctx);
		});

		test(`captures a new vault (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureFirstVault(stage, browser, request, ctx);
		});

		test(`captures shared notes and public links (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureSharedNotes(stage, browser, request, ctx);
		});

		if (viewport === "tablet") continue;

		test(`captures deleted notes (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureDeletedNotes(stage, browser, request, ctx);
		});

		test(`captures invitations and seats (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureInvitations(stage, browser, request, ctx);
		});

		test(`captures a session that ends (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureSessionEnd(stage, browser, request, ctx);
		});

		test(`captures the states of a subscription (${viewport}, ${theme})`, async ({
			browser,
			request,
		}) => {
			await captureSubscription(stage, browser, request, ctx);
		});
	}
}
