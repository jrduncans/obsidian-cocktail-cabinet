import { NUMBER, plainFractions, splitSavedLine, UNIT_QUALIFIER } from './recipe-amount';
import type { VolumeUnit } from './recipe-amount';

/**
 * An ingredient line's amount for several servings, for pouring from the log review: every number in the
 * leading amount is multiplied, so `¾ oz (22.5 ml)` for three is `2¼ oz (67.5 ml)` and `1–2 dashes` for two
 * is `2–4 dashes`. A line with no amount it reads keeps its wording and gains `× 2`. One serving, or a
 * serving count that isn't a positive number, leaves the line as written.
 */
export function scaledLine(text: string, servings: number): string {
	if (servings === 1 || !Number.isFinite(servings) || servings <= 0) return text;
	const { amount, text: wording } = splitSavedLine(text);
	if (!amount) return `${text} × ${scaledNumber(servings)}`;
	return `${scaledAmount(amount, servings)} ${wording}`;
}

/** An amount with every number multiplied; `digits` is how many decimals one without an exact fraction keeps. */
export function scaledAmount(amount: string, factor: number, digits = 2): string {
	if (factor === 1 || !Number.isFinite(factor) || factor <= 0) return amount;
	const scaled = amount.replace(new RegExp(NUMBER, 'g'), (number: string, offset: number) => {
		const quantity = writtenNumber(number);
		if (quantity === null) return number;
		// mL and cL read as decimals (67.5 ml); everything else takes fraction characters (2¼ oz).
		const metric = /^(?:\s*[-–—]\s*[\d.,]+)?\s*(?:ml|millilit|cl|centilit)/i.test(
			amount.slice(offset + number.length),
		);
		return scaledNumber(quantity * factor, !metric, digits);
	});
	return pluralUnits(scaled);
}

const RANGE = `${NUMBER}(?:\\s*[-–—]\\s*${NUMBER})?`;
/** An amount given twice: `1 oz (30 ml)`, `1 oz. / 30 ml.`, or `1 oz · about 30 ml`. */
const RESTATED = new RegExp(
	`^([^()]*?\\p{L}\\.?)\\s*(?:\\(|[/·])\\s*(?:about|approx\\.?|roughly|[~≈])?\\s*(${RANGE}\\s*\\p{L}[\\p{L}\\s.]*?)\\s*\\)?$`,
	'iu',
);
const OUNCES = /(?:oz|ounces?)\.?$/i;
const METRIC = /(?:ml|millilit(?:er|re)s?|cl|centilit(?:er|re)s?)\.?$/i;
const ML = /(?:ml|millilit(?:er|re)s?)\.?$/i;

/** An amount given in two units, only in the reader's: `1 oz` for `1 oz (30 ml)`. One given once stays as written. */
export function amountInUnit(amount: string, unit: VolumeUnit): string {
	const restated = amount.match(RESTATED);
	if (!restated) return amount;
	const stated = [restated[1]!, restated[2]!];
	return (stated.find((text) => (unit === 'ml' ? ML : OUNCES).test(text)) ?? stated[0]!).replace(/\.$/, '');
}

/** The unit an amount is in, for other amounts beside it; the reader's for barspoons and the like. */
export function amountUnit(amount: string, reader: VolumeUnit): VolumeUnit {
	return METRIC.test(amount) ? 'ml' : OUNCES.test(amount) ? 'oz' : reader;
}

/** A range's midpoint, which is what a log pours: `1–2 oz` is `1½ oz`. Anything else is unchanged. */
export function midpointAmount(amount: string): string {
	return amount.replace(new RegExp(`(${NUMBER})\\s*[-–—]\\s*(${NUMBER})`), (range, low: string, high: string) => {
		const [from, to] = [writtenNumber(low), writtenNumber(high)];
		return from === null || to === null ? range : scaledNumber((from + to) / 2, !METRIC.test(amount));
	});
}

/** Whether what's typed is only a number, or a range, to read in the unit it replaces. */
export const isBareNumber = (text: string) => new RegExp(`^${RANGE}$`).test(text.trim());

const ML_PER_OZ = 29.5735295625;

/**
 * A volume written in the reader's unit, as a split part starts: `1½ oz` (fraction characters where exact,
 * else up to two decimals) or `44.4 ml`. `recipeVolumeMl` reads it back to the same pour.
 */
export function volumeAmount(ml: number, unit: VolumeUnit): string {
	return `${volumeNumber(ml, unit)} ${unit}`;
}

/** A volume's number in the reader's unit, as `volumeAmount` writes it, without the unit. */
export function volumeNumber(ml: number, unit: VolumeUnit): string {
	if (unit === 'ml') return String(Number(ml.toFixed(1)));
	return scaledNumber(Number((ml / ML_PER_OZ).toFixed(6)));
}

/** The jigger step splits use: a quarter ounce, or 5 mL. */
export function jiggerStepMl(unit: VolumeUnit): number {
	return unit === 'ml' ? 5 : ML_PER_OZ / 4;
}

/**
 * A line split in two as a starting point, in amounts a jigger measures: whole quarter ounces (¾ oz is
 * ½ oz and ¼ oz) or whole 5 mL, the larger part first, adding up to the line. A line too small to split
 * that way is halved.
 */
export function splitAmounts(ml: number, unit: VolumeUnit): [string, string] {
	const step = jiggerStepMl(unit);
	const first = Math.ceil((ml / 2 - 1e-6) / step) * step;
	const parts: [number, number] = ml >= 2 * step - 1e-6 ? [first, ml - first] : [ml / 2, ml / 2];
	return [volumeAmount(parts[0], unit), volumeAmount(parts[1], unit)];
}

const FRACTIONS: Record<string, number> = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3 };
Object.assign(FRACTIONS, { '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 });

/** The value of a number as recipes write it: `1 1/2`, `1½`, `2⁄3`, `.75`, or `22,5`. */
function writtenNumber(number: string): number | null {
	const text = plainFractions(number).trim();
	const character = text.match(/^(\d*)\s*([¼½¾⅓⅔⅛⅜⅝⅞])$/);
	if (character) return Number(character[1] || 0) + FRACTIONS[character[2]!]!;
	const fraction = text.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
	if (fraction) return Number(fraction[1] || 0) + Number(fraction[2]) / Number(fraction[3]);
	const value = Number(text.replace(',', '.'));
	return Number.isFinite(value) ? value : null;
}

const CHARACTERS: Record<string, string> = {
	'1/8': '⅛',
	'1/4': '¼',
	'3/8': '⅜',
	'1/3': '⅓',
	'1/2': '½',
	'5/8': '⅝',
	'2/3': '⅔',
	'3/4': '¾',
	'7/8': '⅞',
};

/** A whole number with a fraction character where one is exact (`2¼`), otherwise up to `digits` decimals. */
function scaledNumber(value: number, fractions = true, digits = 2): string {
	if (!fractions) return String(Number(value.toFixed(digits)));
	const whole = Math.floor(value + 1e-9);
	const rest = value - whole;
	if (rest < 1e-9) return String(whole);
	for (const denominator of [2, 3, 4, 8]) {
		const numerator = Math.round(rest * denominator);
		if (Math.abs(rest * denominator - numerator) > 1e-6) continue;
		const character =
			CHARACTERS[`${numerator / gcd(numerator, denominator)}/${denominator / gcd(numerator, denominator)}`];
		if (character) return `${whole || ''}${character}`;
	}
	return String(Number(value.toFixed(digits)));
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

const PLURALS: Record<string, string> = {
	dash: 'dashes',
	drop: 'drops',
	barspoon: 'barspoons',
	teaspoon: 'teaspoons',
	tablespoon: 'tablespoons',
	ounce: 'ounces',
	part: 'parts',
	sprig: 'sprigs',
	leaf: 'leaves',
	slice: 'slices',
	wedge: 'wedges',
	piece: 'pieces',
};

/** An amount with its number replaced, keeping its unit: `2 dashes` with `3` is `3 dashes`. */
export function resizedAmount(amount: string, number: string): string {
	return pluralUnits(amount.replace(new RegExp(`${NUMBER}(?:\\s*[-–—]\\s*${NUMBER})?`), number));
}

/** `1 dash` doubled reads `2 dashes`: a singular unit after a number above one takes its plural. */
function pluralUnits(amount: string): string {
	return amount.replace(
		new RegExp(`(${NUMBER})(\\s*(?:${UNIT_QUALIFIER})?)([a-z]+)\\b`, 'gi'),
		(match, number: string, space: string, unit: string) => {
			const plural = PLURALS[unit.toLowerCase()];
			if (!plural || (writtenNumber(number) ?? 0) <= 1) return match;
			return `${number}${space}${unit[0] === unit[0]!.toUpperCase() ? plural[0]!.toUpperCase() + plural.slice(1) : plural}`;
		},
	);
}
