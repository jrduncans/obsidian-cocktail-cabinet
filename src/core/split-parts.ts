import type { VolumeUnit } from './recipe-amount';
import { partAmount } from './logging-plan';
import type { LinePart } from './logging-plan';
import { jiggerStepMl, splitAmounts, volumeAmount, volumeNumber } from './scaled-amount';

/** Under this many mL apart, parts count as adding up to the line. */
const MATCH_ML = 0.5;

/**
 * How a split's parts compare with the line, per serving: “1½ of 1½ oz”, or “1¼ of 1½ oz, ¼ oz under”
 * (docs/emptying-bottles.md#splits). Parts without an amount it reads count as nothing. `matches` is
 * false when they don't add up, so the total can be marked.
 */
export function splitTotal(
	lineMl: number,
	parts: readonly LinePart[],
	unit: VolumeUnit,
): { text: string; matches: boolean } {
	const total = parts.reduce((sum, part) => sum + (partAmount(part.amount, unit)?.ml ?? 0), 0);
	const label = unit === 'ml' ? 'mL' : 'oz';
	const text = `${volumeNumber(total, unit)} of ${volumeNumber(lineMl, unit)} ${label}`;
	const difference = total - lineMl;
	if (Math.abs(difference) < MATCH_ML) return { text, matches: true };
	const by = `${volumeNumber(Math.abs(difference), unit)} ${label} ${difference < 0 ? 'under' : 'over'}`;
	return { text: `${text}, ${by}`, matches: false };
}

/**
 * In a linked two-part split, the other part's amount after you edit one: the rest of the line. `null`
 * when it should stay as it is: unlinked, three or more parts, or an amount it can't read.
 */
export function followingAmount(
	lineMl: number,
	parts: readonly LinePart[],
	edited: number,
	unit: VolumeUnit,
	linked: boolean,
): string | null {
	if (!linked || parts.length !== 2) return null;
	const typed = partAmount(parts[edited]!.amount, unit);
	if (!typed) return null;
	return volumeAmount(Math.max(0, lineMl - typed.ml), unit);
}

/**
 * Linking two parts again makes them add up: the second becomes the rest of the line, or the first when
 * only the second reads. Returns the new amounts, or `null` when neither part reads.
 */
export function relinkedAmounts(lineMl: number, parts: readonly LinePart[], unit: VolumeUnit): [string, string] | null {
	if (parts.length !== 2) return null;
	const second = followingAmount(lineMl, parts, 0, unit, true);
	if (second !== null) return [parts[0]!.amount, second];
	const first = followingAmount(lineMl, parts, 1, unit, true);
	return first === null ? null : [first, parts[1]!.amount];
}

/**
 * The two parts for **It ran out partway, so I topped up…**: the bottle that ran out, starting at what the
 * record says is open per serving, in whole jigger steps, at least one step and leaving at least one for
 * the topper; then a part to select with the rest of the line. With nothing open on record, as much as the
 * line or more (so the record is off), or a line too small for two steps, it starts as a split does
 * (`splitAmounts`).
 */
export function ranOutParts(
	path: string,
	lineMl: number,
	openMl: number,
	servings: number,
	unit: VolumeUnit,
): [LinePart, LinePart] {
	const step = jiggerStepMl(unit);
	const perServing = Number.isFinite(servings) && servings > 0 ? openMl / servings : openMl;
	// The record helps only when it agrees the bottle couldn't fill the line; otherwise start as a split.
	if (!(perServing > 0) || perServing >= lineMl - 1e-6 || lineMl < 2 * step - 1e-6) {
		const [one, two] = splitAmounts(lineMl, unit);
		return [
			{ path, amount: one },
			{ path: null, amount: two },
		];
	}
	const steps = Math.min(Math.max(Math.round(perServing / step), 1), Math.floor((lineMl + 1e-6) / step) - 1);
	const first = steps * step;
	return [
		{ path, amount: volumeAmount(first, unit) },
		{ path: null, amount: volumeAmount(lineMl - first, unit) },
	];
}
