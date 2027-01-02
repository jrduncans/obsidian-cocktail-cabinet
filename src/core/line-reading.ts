import {
	DEFAULT_VOLUME_UNIT,
	lineVolumeMl,
	NUMBER,
	recipeVolumeMl,
	splitIngredient,
	splitSavedLine,
	statedAmount,
	UNIT_QUALIFIER,
} from './recipe-amount';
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
/** A top's volume wherever the line says it: `Top with 2 oz soda`. Every volume `recipeVolumeMl` reads. */
const VOLUME_IN_TEXT = new RegExp(
	String.raw`(?<![\d.,/⁄])${NUMBER}\s*(?:${UNIT_QUALIFIER})?(?:ml|millilit(?:er|re)s?|cl|centilit(?:er|re)s?|(?:fl\.?\s*)?oz|ounces?|barspoons?|teaspoons?|tablespoons?|tsp|tbsp)\b`,
	'i',
);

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
		const ml = stated ? recipeVolumeMl(stated[0]) : null;
		return ml !== null ? { shape: 'measured', ml } : { shape: 'top', ml: null };
	}
	if (IGNORED.test(whole)) return { shape: 'ignored', ml: null };
	return { shape: 'unmeasured', ml: null };
}

/** Whether a line is a top or fill that gives no amount, so logging offers a blank one to fill in. */
export const isTopUp = (text: string) => readLine(text).shape === 'top';

/** What a top says before its ingredient: `Top with `, `Fill the glass with `, or `Top: `. */
const TOP_LEAD = /^(?:.*?\b(?:top|topped|fill|filled)\b.*?\bwith\s+|(?:top|fill)(?:\s+(?:up|off))?\s*[:,]?\s+)/i;
/** Words for an amount that a real one replaces: `a splash of`, `some`. */
const VAGUE_AMOUNT = /^(?:an?\s+(?:[\p{L}-]+\s+){1,3}?of|a\s+little|some)\s+/iu;

/**
 * A top with its amount given, or replaced, where a recipe would say it: `Top with [[Prosecco]]` with `3 oz`
 * is `Top with 3 oz [[Prosecco]]`, and `[[Prosecco]], to top` is `3 oz [[Prosecco]], to top`. Any other line
 * is unchanged.
 */
export function topWithAmount(text: string, amount: string): string {
	if (!TOP.test(text)) return text;
	const stated = text.match(VOLUME_IN_TEXT);
	if (stated) {
		const from = text.slice(stated.index);
		const saved = splitSavedLine(from);
		const rest = saved.amount ? saved.text : from.slice(stated[0].length).trimStart();
		return `${text.slice(0, stated.index)}${amount} ${rest}`.trimEnd();
	}
	// Only words before the link: its own text may say “top with”.
	const lead = text.split('[[')[0]!.match(TOP_LEAD)?.[0] ?? '';
	return `${lead}${amount} ${text.slice(lead.length).replace(VAGUE_AMOUNT, '')}`;
}
