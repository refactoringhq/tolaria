import { randomUUID } from "node:crypto";
import { type FrontAnswer, json, refusal } from "./shareFrontAnswers";
import { type AboutNote, isThere, UNTOLD } from "./shareFrontPlaces";

/**
 * Who the stand-in front end lets into the vault (TOL-431, TOL-638), kept apart from its routing in
 * shareFront.ts. As at the hosted one:
 *
 * - Someone with an account gets a single note at once. Everything else is an invitation, which
 *   lasts two weeks; inviting the same person to the same again renews it.
 * - Everyone with the whole vault needs a paid seat. The owner sees the price before anyone is
 *   invited (`402 seat_confirmation_required`); the seat is added when the invitation is accepted.
 * - Everyone else is a free named guest, at most five per paid seat (`402 guest_limit`). People who
 *   are only invited count, too.
 */

const GUESTS_PER_SEAT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
/** What a seat costs a year, in cents. */
export const SEAT_PRICE = 9600;

/** Someone who has the whole vault (`*`) or a note, or is invited to it. */
export interface Holder {
	person: string;
	scope: string;
}

function membersOf(holders: readonly Holder[]): Set<string> {
	const members = holders.filter(({ scope }) => scope === "*");
	return new Set(members.map(({ person }) => person));
}

function guestsOf(holders: readonly Holder[]): Set<string> {
	const members = membersOf(holders);
	const people = holders.map(({ person }) => person);
	return new Set(people.filter((person) => !members.has(person)));
}

/** The owner's paid seats: their own, and one for each member. */
export class SeatPlan {
	paidSeats = 1;

	summary(holders: readonly Holder[]) {
		const guests = guestsOf(holders).size;
		return {
			paidSeats: this.paidSeats,
			guestsPerSeat: GUESTS_PER_SEAT,
			guests,
		};
	}

	/** Whether this person would be one guest too many. */
	isFullFor({ person }: Holder, holders: readonly Holder[]): boolean {
		const known = holders.some((holder) => holder.person === person);
		return !known && guestsOf(holders).size >= this.paidSeats * GUESTS_PER_SEAT;
	}

	/** The seats needed once this person and everyone invited so far have joined. */
	seatsWith({ person }: Holder, holders: readonly Holder[]): number {
		return membersOf(holders).add(person).size + 1;
	}

	/** Pays for everyone who has joined. */
	payFor(holders: readonly Holder[]): void {
		this.paidSeats = Math.max(this.paidSeats, membersOf(holders).size + 1);
	}

	/** What that many seats cost, in a trial that ends in ten days. */
	quote(seats: number) {
		const amount = seats * SEAT_PRICE;
		return {
			seats,
			paidSeats: this.paidSeats,
			amount,
			currentAmount: this.paidSeats * SEAT_PRICE,
			amountDue: 0,
			amountAtTrialEnd: amount,
			currency: "usd",
			plan: "cloud",
			interval: "year",
			trialEnd: Date.now() + 10 * DAY_MS,
		};
	}
}

/** What is offered: the whole vault (`*`) or a note, and what the person may do there. */
export interface Offer {
	scope: string;
	title: string;
	role: "editor" | "viewer";
}

/** Whom an invitation is for: an email address or a GitHub username. */
export interface Contact {
	email: string | null;
	github: string | null;
}

interface InvitationRecord extends Offer, Contact, AboutNote {
	id: string;
	/** The owner agreed to pay for another seat. */
	confirmed: boolean;
	createdAt: number;
	sentAt: number;
	expiresAt: number;
}

function twoWeeks() {
	const sentAt = Date.now();
	return { sentAt, expiresAt: sentAt + 14 * DAY_MS };
}

interface InvitationDeskOptions {
	vaultId: string;
	/** Where the front answers, for the links people are sent. */
	origin: () => string;
	seats: SeatPlan;
	/** Everyone who has something in the vault already. */
	sharedWith: () => Holder[];
	/** One key per person, however they were named: their account's id, else the address. */
	personOf: (contact: Contact) => string;
}

export class InvitationDesk {
	private readonly options: InvitationDeskOptions;
	private readonly records = new Map<string, InvitationRecord>();

	constructor(options: InvitationDeskOptions) {
		this.options = options;
	}

	/** Everyone who has something in the vault, or is invited to it. */
	holders(): Holder[] {
		const invited = this.open().map((open) => ({
			person: this.options.personOf(open),
			scope: open.scope,
		}));
		return [...this.options.sharedWith(), ...invited];
	}

	list() {
		return this.open().map((open) => this.view(open));
	}

	/** All that nobody has accepted yet, with those to notes that are gone. */
	all(): InvitationRecord[] {
		return [...this.records.values()];
	}

	/** Those that still lead somewhere. */
	private open(): InvitationRecord[] {
		return this.all().filter(isThere);
	}

	private byId(id: string): InvitationRecord | undefined {
		return this.open().find((open) => open.id === id);
	}

	clear(): void {
		this.records.clear();
	}

	/** Invites someone, or says what has to be paid or removed first. */
	invite(contact: Contact, offer: Offer, confirmSeat: boolean): FrontAnswer {
		const open = this.find(contact, offer);
		const confirmed = confirmSeat || open?.confirmed === true;
		const person = this.options.personOf(contact);
		const refused = this.refusalOf({ person, scope: offer.scope }, confirmed);
		if (refused) return refused;
		const { email, github } = contact;
		const { scope, title, role } = offer;
		const kept = {
			id: randomUUID(),
			createdAt: Date.now(),
			...open,
			...{ email, github, scope, title, role, confirmed },
		};
		return this.sent(open ? 200 : 201, { ...kept, ...twoWeeks() });
	}

	/** The answer to `route` about one invitation, or null when it isn't about any. */
	answer(route: string, { role }: Record<string, unknown>): FrontAnswer | null {
		const asked = /^(\w+) \/api\/shares\/invitations\/([\w-]+)(\/send)?$/u.exec(
			route,
		);
		if (!asked) return null;
		const [, method, id = "", send] = asked;
		const open = this.byId(id);
		if (!open) return refusal(404, "not_found");
		if (method === "POST" && send)
			return this.sent(200, { ...open, ...twoWeeks() });
		if (method === "DELETE") return this.cancel(open);
		if (role !== "editor" && role !== "viewer")
			return refusal(400, "invalid_request");
		return json(200, { invitation: this.view(this.keep({ ...open, role })) });
	}

	/** Hands an invitation over to the person it is for; null for anyone else. */
	accept(id: string, person: string): Offer | null {
		const open = this.byId(id);
		if (!open || this.options.personOf(open) !== person) return null;
		this.records.delete(id);
		return open;
	}

	private refusalOf(joining: Holder, confirmed: boolean): FrontAnswer | null {
		const { seats } = this.options;
		const holders = this.holders();
		if (joining.scope !== "*")
			return seats.isFullFor(joining, holders)
				? refusal(402, "guest_limit")
				: null;
		const needed = seats.seatsWith(joining, holders);
		if (confirmed || needed <= seats.paidSeats) return null;
		const code = "seat_confirmation_required";
		return json(402, {
			error: { code, message: code },
			seat: seats.quote(needed),
		});
	}

	/** Only an address can be emailed. */
	private sent(status: number, open: InvitationRecord): FrontAnswer {
		return json(status, {
			invitation: this.view(this.keep(open)),
			sent: open.email !== null,
		});
	}

	private cancel({ id }: InvitationRecord): FrontAnswer {
		this.records.delete(id);
		return json(200, { revoked: true });
	}

	private find(
		{ email, github }: Contact,
		{ scope }: Offer,
	): InvitationRecord | undefined {
		const isSame = (open: InvitationRecord) =>
			open.email === email && open.github === github;
		return this.open().find((open) => open.scope === scope && isSame(open));
	}

	/** What the front tells: everything but what the owner agreed to. */
	private view(open: InvitationRecord) {
		const { vaultId, origin } = this.options;
		const url = `${origin()}/invites/${open.id}`;
		return { ...open, ...UNTOLD, confirmed: undefined, vaultId, url };
	}

	private keep(record: InvitationRecord): InvitationRecord {
		this.records.set(record.id, record);
		return record;
	}
}
