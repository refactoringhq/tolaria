/**
 * What the pricing page says about the plans. Every price and every other number on it is from here.
 *
 * What people are charged is defined in the private repository `tolaria-cloud`, by its billing page
 * (`worker/src/billingPage.ts` and the prices it reads). The two repositories can't import from each
 * other: whoever changes a plan there changes it here too. Storage per seat is left out on purpose,
 * because the hosted version doesn't set it yet.
 */

/** Where people sign up for the hosted version and log in. */
export const HOSTED_APP = "https://tolaria.lucaron.in";

export type Billed = "yearly" | "monthly";

export interface HostedPlan {
	name: string;
	/** Dollars per seat and month, billed for a whole year. */
	yearly: number;
	/** Dollars per seat and month, billed every month. */
	monthly: number;
	points: string[];
}

const TRIAL_DAYS = 14;
const GUESTS_PER_SEAT = 5;
const READ_ONLY_DAYS = 30;

export const HOSTED_PLANS: HostedPlan[] = [
	{
		name: "Cloud",
		yearly: 8,
		monthly: 10,
		points: [
			"Your vault in the browser",
			"Live editing with others",
			"12 months of history",
			`${GUESTS_PER_SEAT} free guests per seat`,
		],
	},
	{
		name: "Pro",
		yearly: 16,
		monthly: 20,
		points: ["Everything in Cloud", "Full history"],
	},
];

/** How much cheaper a seat is when it is billed yearly, in percent. */
export const YEARLY_DISCOUNT = 20;

/** One plan as the page shows it. */
export interface PlanCard {
	name: string;
	price: string;
	/** What the price is for. */
	unit: string;
	points: string[];
	action: string;
	link: string;
}

const DESKTOP: PlanCard = {
	name: "Desktop",
	price: "Free",
	unit: "macOS, Windows and Linux",
	points: [
		"Your notes stay on your computer",
		"Sync with your own Git repository",
		"No account",
	],
	action: "Download",
	link: "/download/",
};

/** The page's columns, with the prices for one way of paying. */
export function planCards(billed: Billed): PlanCard[] {
	const hosted = HOSTED_PLANS.map(({ name, points, ...price }) => ({
		name,
		price: `$${billed === "yearly" ? price.yearly : price.monthly}`,
		unit: `per seat a month, billed ${billed}`,
		points,
		action: `Start ${TRIAL_DAYS}-day trial`,
		link: `${HOSTED_APP}/signup`,
	}));
	return [DESKTOP, ...hosted];
}

export const TRIAL_NOTE = `The trial needs a card. Nothing is charged for ${TRIAL_DAYS} days. Tax is added at checkout where it applies.`;

export const QUESTIONS = [
	{
		question: "What is a seat?",
		answer: `One person with the whole vault. Guests on single notes are free, ${GUESTS_PER_SEAT} per seat, and people with a public link are never billed.`,
	},
	{
		question: "What happens after the trial?",
		answer: `Your card is charged for your seats. Cancel before and you pay nothing. Your vault is then read-only for ${READ_ONLY_DAYS} days, so you can export it before it is deleted.`,
	},
	{
		question: "Can I leave with my notes?",
		answer:
			"Yes. They are Markdown files in Git. Download a .zip or clone them at any time. A large vault can only be cloned.",
	},
	{
		question: "Can I host it myself?",
		answer: "Yes. The self-hosted server is free.",
	},
];
