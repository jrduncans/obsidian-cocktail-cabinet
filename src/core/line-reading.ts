import { DEFAULT_VOLUME_UNIT, lineVolumeMl, recipeVolumeMl, splitIngredient, statedAmount } from './recipe-amount';
import type { VolumeUnit } from './recipe-amount';

/**
 * How an ingredient line pours, read the same way by the alcohol estimate, logging, and availability
 * (docs/alcohol-estimate.md#reading-each-line). Each decides what to do with a shape: the estimate counts
 * dashes and assumes a top's pour, while logging subtracts only measured lines and ranges.
 */

/** A dash is about 1/32 oz; a drop far less. */
export const DASH_ML = 0.92;
export const DROP_ML = 0.05;

export type LineShape = 'measured' | 'dash' | 'range' | 'top' | 'unmeasured' | 'ignored';
export type LineReading =
	| { shape: 'measured' | 'dash'; ml: number }
	/** `ml` is the midpoint. */
	| { shape: 'range'; ml: number; lowMl: number; highMl: number }
	/** A “top” or “fill” with no amount; an ignored line pours nothing that matters. */
	| { shape: 'top' | 'unmeasured' | 'ignored'; ml: null };

const IGNORED =
	/\b(?:rinse|rinsed|spritz|mist|garnish|garnished|peel|twist|wheel|wedge|sprig|leaf|leaves|oils?|zest|swath)\b/i;
const TOP = /\b(?:top|topped|fill|filled)\b/i;
const VOLUME_IN_TEXT = /(\d+(?:\s+\d+\s*\/\s*\d+|\s*\/\s*\d+|[.,]\d+)?|\d*[¼½¾⅓⅔⅛⅜⅝⅞])\s*(ml|cl|oz|ounces?)\b/i;

/**
 * How many dashes or drops: a number, or the midpoint of a range (“2–4”). A range of dashes
 * spans about a mL, too little to read as a range.
 */
function dashCount(text: string): number | null {
	const single = recipeVolumeMl(`${text} ml`);
	if (single !== null) return single;
	const range = text.match(/^(.+?)\s*[-–—]\s*(.+)$/i);
	if (!range) return null;
	const low = recipeVolumeMl(`${range[1]} ml`);
	const high = recipeVolumeMl(`${range[2]} ml`);
	return low !== null && high !== null ? (low + high) / 2 : null;
}

/** The volume a line pours per serving, and its shape. */
export function readLine(line: string, volumeUnit: VolumeUnit = DEFAULT_VOLUME_UNIT): LineReading {
	const { amount: written, text } = splitIngredient(line);
	const amount = statedAmount(written);
	const measured = amount ? lineVolumeMl(line, volumeUnit) : null;
	if (measured !== null) return { shape: 'measured', ml: measured };
	const dashes = amount.match(/^(.+?)\s*(dash(?:es)?|drops?)$/i);
	if (dashes) {
		const count = dashCount(dashes[1]!);
		if (count !== null) return { shape: 'dash', ml: count * (/^d(?:ash)/i.test(dashes[2]!) ? DASH_ML : DROP_ML) };
	}
	const range = amount.match(/^(.+?)\s*[-–—]\s*(.+?)\s*([a-z.]+)$/i);
	if (range) {
		const low = recipeVolumeMl(`${range[1]} ${range[3]}`);
		const high = recipeVolumeMl(`${range[2]} ${range[3]}`);
		if (low !== null && high !== null)
			return { shape: 'range', ml: (low + high) / 2, lowMl: Math.min(low, high), highMl: Math.max(low, high) };
	}
	const whole = `${amount} ${text}`;
	if (TOP.test(whole)) {
		const stated = whole.match(VOLUME_IN_TEXT);
		const ml = stated ? recipeVolumeMl(`${stated[1]} ${stated[2]}`) : null;
		return ml !== null ? { shape: 'measured', ml } : { shape: 'top', ml: null };
	}
	if (IGNORED.test(whole)) return { shape: 'ignored', ml: null };
	return { shape: 'unmeasured', ml: null };
}
