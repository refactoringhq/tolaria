const PLURAL_OVERRIDES = new Map([
	["Person", "People"],
	["Responsibility", "Responsibilities"],
]);

function endsWithLatinLetter(type: string): boolean {
	const lastCharacter = Array.from(type).at(-1);
	return Boolean(
		lastCharacter &&
			/\p{Script=Latin}/u.test(lastCharacter) &&
			/\p{Letter}/u.test(lastCharacter),
	);
}

export function pluralizeType(type: string): string {
	if (!endsWithLatinLetter(type)) return type;

	const override = PLURAL_OVERRIDES.get(type);
	if (override) return override;
	return pluralizeRegularType(type);
}

function pluralizeRegularType(type: string): string {
	if (hasSibilantEnding(type)) return `${type}es`;
	if (hasConsonantYEnding(type)) return `${type.slice(0, -1)}ies`;
	return `${type}s`;
}

function hasSibilantEnding(type: string): boolean {
	return ["s", "x", "ch", "sh"].some((ending) => type.endsWith(ending));
}

function hasConsonantYEnding(type: string): boolean {
	return type.endsWith("y") && !/[aeiou]y$/i.test(type);
}
