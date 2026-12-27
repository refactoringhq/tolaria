import type { AccountUser, NamedPerson } from "./accountTypes";

/** A person's own name, else their GitHub username, else their address. */
export function shownName(person: AccountUser | NamedPerson): string {
	const github = person.github ? `@${person.github}` : null;
	const id = "id" in person ? person.id : person.userId;
	return person.name ?? github ?? person.email ?? id;
}

/**
 * The name others see next to a note someone has open. Visitors of a public link are among
 * them, so it never gives away the person's address.
 */
export function publicName(user: AccountUser | null): string | null {
	return user?.name ?? user?.github ?? user?.email?.split("@").at(0) ?? null;
}
