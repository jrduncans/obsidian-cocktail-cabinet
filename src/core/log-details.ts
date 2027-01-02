import type { StockSource } from './logging-stock';
import { inStock, SKIP_LINE } from './logging-lines';
import type { LoggingLines } from './logging-lines';
import { partAmount } from './logging-plan';
import type { LineSelection } from './logging-plan';
import { fractionAmount, NUMBER, recipeVolumeMl, splitSavedLine } from './recipe-amount';
import type { VolumeUnit } from './recipe-amount';
import { isTopUp, topWithAmount } from './line-reading';
import {
	amountInUnit,
	amountUnit,
	isBareNumber,
	midpointAmount,
	resizedAmount,
	scaledAmount,
	volumeAmount,
} from './scaled-amount';
import { wikiLink } from './schema';
import { ingredientLines } from './unlinked-lines';

/**
 * Whether a daily entry lists what was poured (docs/cabinet-design.md#what-you-poured). A one-off always
 * lists its ingredients, so `none` leaves them as entered there.
 */
export type DetailStyle = 'none' | 'list';

/** What a log says was poured: each ingredient per serving, as `pouredLines` writes them. */
export interface LogDetails {
	style: DetailStyle;
	lines: string[];
}

/** An ingredient line in the log review; `ml` only when its pour can be subtracted. */
export interface AmountLine {
	text: string;
	ml?: number;
	range?: { lowMl: number; highMl: number };
}

/** Whether a line's amount can be entered: it starts with one, or it's a top that gives none. */
export const takesAmount = (text: string) => !!splitSavedLine(text).amount || isTopUp(text);

/**
 * The recipe's amount per serving, in the reader's unit when it gives two: `1 oz` for `1 oz (30 ml)`. It's
 * never converted, so what's shown is what's subtracted.
 */
export function recipeAmount(line: AmountLine, unit: VolumeUnit): string {
	const amount = amountInUnit(splitSavedLine(line.text).amount, unit);
	if (!amount || line.ml === undefined || line.range) return amount;
	const shown = recipeVolumeMl(amount, unit);
	// What's poured is stated beside something else, as in `2 dashes (2 ml)`.
	return shown !== null && Math.abs(shown - line.ml) < 1e-6 ? amount : volumeAmount(line.ml, 'ml');
}

/** The amount a line's field starts at, per serving: the recipe's, a measured range's midpoint, or blank for a top without one. */
export function startingAmount(line: AmountLine, unit: VolumeUnit): string {
	const amount = recipeAmount(line, unit);
	return line.range ? midpointAmount(amount) : amount;
}

/**
 * What's typed in a line's field, which shows the amount for every serving, as an amount per serving; `null`
 * when it's blank or still the recipe's. A number alone keeps the field's unit: `3/4` over `1 oz` is `¾ oz`;
 * in a blank field it's in `unit`.
 */
export function typedAmount(
	line: AmountLine,
	typed: string,
	servings: number,
	unit: VolumeUnit,
	fractions = true,
): string | null {
	const text = typed.trim();
	if (!text) return null;
	const start = scaledAmount(startingAmount(line, unit), servings);
	const whole = isBareNumber(text) ? (start ? resizedAmount(start, text) : `${text} ${unit}`) : text;
	const [before, after] = [recipeVolumeMl(start), recipeVolumeMl(whole)];
	if (whole === start || (before !== null && after !== null && Math.abs(before - after) < 1e-6)) return null;
	// Enough decimals that the servings add back up to what was typed.
	return scaledAmount(fractions ? fractionAmount(whole) : whole, 1 / servings, 9);
}

/** An amount per serving as written down: thirds of 100 ml are 33.33 ml. */
const writtenAmount = (amount: string) =>
	amount.replace(/\d+\.\d{3,}/g, (number) => String(Number(Number(number).toFixed(2))));

/** The line with its leading amount, and any restated volume, replaced; a top's goes where it reads naturally. */
export function withAmount(text: string, amount: string): string {
	const parts = splitSavedLine(text);
	if (!amount) return text;
	return parts.amount ? `${amount} ${parts.text}` : topWithAmount(text, amount);
}

const LINK = /\[\[([^\]]+)\]\]/g;

/** Whether a line's one link already names the source poured. */
function namesSource(text: string, source: StockSource, targets: readonly string[] = []): boolean {
	const { path } = source.note;
	const links = [...text.matchAll(LINK)];
	if (links.length !== 1) return false;
	const full = path.replace(/\.md$/, '');
	const target = links[0]![1]!.split('|')[0]!.split('#')[0]!.replace(/\.md$/, '');
	return targets.includes(path) || target === full || target === full.split('/').at(-1);
}

/** The line with what was poured in parentheses after its last link: `2 oz [[Light Rum]] ([[Planteray 3 Stars]])`. */
function withPouredAfter(text: string, poured: string): string {
	const last = [...text.matchAll(LINK)].at(-1);
	const end = last ? last.index + last[0].length : text.length;
	return `${text.slice(0, end)} (${poured})${text.slice(end)}`;
}

const POURED = String.raw`(?:${NUMBER}\s*\p{L}+\.?\s+)?\[\[[^\]]+\]\]`;
const POURED_AFTER = new RegExp(String.raw`(\]\]) \(${POURED}(?:, ${POURED})*\)`, 'gu');

/** What a one-off's listed line called for, without the bottles poured for it, as a recipe saved from it reads. */
export const calledFor = (line: string) => line.replace(POURED_AFTER, '$1');

/** The line naming the source poured: its link replaced, keeping the words around it. */
function withSource(text: string, source: StockSource, targets: readonly string[] = []): string {
	const { path, name } = source.note;
	const links = [...text.matchAll(LINK)];
	// Alternatives (`[[Rye]] or [[Bourbon]]`) come down to the one poured.
	if (links.length !== 1) {
		const { amount } = splitSavedLine(text);
		const last = links.at(-1);
		if (amount || !last) return [amount, wikiLink(path, name)].filter(Boolean).join(' ');
		// The words around them stay where there's no leading amount: `Top with 3 oz [[Prosecco]] or [[Cava]]`.
		return `${text.slice(0, links[0]!.index)}${wikiLink(path, name)}${text.slice(last.index + last[0].length)}`;
	}
	if (namesSource(text, source, targets)) return text;
	return text.replace(LINK, () => wikiLink(path, name));
}

/**
 * Every ingredient line as poured, per serving, in the recipe's order: changed amounts always, and with
 * `exact` amounts given in two units only in the reader's, and the bottle or other stock selected, one line
 * per part of a split. Lines with nothing selected, and ones that pour no volume, stay as written.
 * `keepCalled` keeps what each line calls for, with what was poured after it, for a drink with no recipe.
 */
export function pouredLines(options: {
	content: string;
	lines: LoggingLines;
	sources: readonly StockSource[];
	selections: ReadonlyMap<number, LineSelection>;
	/** Changed amounts per serving, from `typedAmount`. */
	amounts: ReadonlyMap<number, string>;
	unit: VolumeUnit;
	fractions?: boolean;
	exact: boolean;
	keepCalled?: boolean;
}): string[] {
	const { lines, sources, selections, amounts, unit, fractions } = options;
	const sourceAt = (path: string | null | undefined) => sources.find((source) => source.note.path === path);
	const named = (text: string, source: StockSource, targets?: readonly string[]) => {
		if (!options.keepCalled) return withSource(text, source, targets);
		return namesSource(text, source, targets)
			? text
			: withPouredAfter(text, wikiLink(source.note.path, source.note.name));
	};
	return ingredientLines(options.content).flatMap(({ line: id, text }) => {
		const counted = lines.counted.find((line) => line.id === id);
		const changed = amounts.get(id);
		const amount = changed ?? (options.exact ? startingAmount(counted ?? { text }, unit) : undefined);
		const written = amount === undefined ? text : withAmount(text, writtenAmount(amount));
		if (!options.exact) return [written];
		if (!counted) {
			// A dash of bitters: the one bottle it can have come from. Other stock (limes for lime juice) isn't what's poured.
			const used = sourceAt(lines.skipped.find((line) => line.id === id)?.used);
			return [used?.note.kind === 'bottle' && inStock(used) ? named(written, used) : written];
		}
		const choice = selections.get(id);
		if (Array.isArray(choice)) {
			const parts = choice.flatMap((part) => {
				const source = sourceAt(part.path);
				const ml = partAmount(part.amount, unit)?.ml;
				if (!source || !ml) return [];
				const typed = part.amount.trim();
				const poured = isBareNumber(typed)
					? `${typed} ${unit}`
					: fractions === false
						? typed
						: fractionAmount(typed);
				return [{ source, poured, ml }];
			});
			if (!parts.length) return [written];
			if (!options.keepCalled)
				return parts.map(({ source, poured }) => withSource(withAmount(text, poured), source, counted.targets));
			// One line, so a saved recipe has one: `2 oz [[Gin]] (1½ oz [[Beefeater]], ½ oz [[Plymouth]])`.
			const total = parts.reduce((sum, part) => sum + part.ml, 0);
			const line = (changed === undefined ? undefined : partAmount(changed, unit)?.ml) ?? counted.ml;
			const lineUnit = amountUnit(amount ?? '', unit);
			return [
				withPouredAfter(
					Math.abs(total - line) < 0.5 ? written : withAmount(text, volumeAmount(total, lineUnit)),
					parts
						.map(({ source, poured }) => `${poured} ${wikiLink(source.note.path, source.note.name)}`)
						.join(', '),
				),
			];
		}
		const source = choice === SKIP_LINE ? undefined : sourceAt(choice);
		return [source ? named(written, source, counted.targets) : written];
	});
}
