import { DEFAULT_VOLUME_UNIT, recipeVolumeMl } from './recipe-amount';
import type { VolumeUnit } from './recipe-amount';
import { isBareNumber } from './scaled-amount';
import { PROP } from './schema';
import { SKIP_LINE } from './logging-lines';
import type { LoggingLines, SkippedLine } from './logging-lines';
import { planDrawdown } from './logging-stock';
import type { DrawdownPlan, SelectedPour, StockAfter, StockSource } from './logging-stock';

/** One part of a line split between sources: a source (or none yet) and the amount as typed. */
export interface LinePart {
	path: string | null;
	amount: string;
}
/** A line's choice: one source for the whole pour, `SKIP_LINE`, or parts from several sources. */
export type LineSelection = string | LinePart[];

export interface LoggingPlan extends DrawdownPlan {
	selected: StockSource[];
	/** Sources used without subtracting (see `SkippedLine.used`); logging records their last used too. */
	alsoUsed: string[];
	skipped: SkippedLine[];
	servings: number;
	/** Lines still waiting for a selection. */
	unselected: number;
}

/** An amount per serving as typed: mL or oz like a recipe, or a number alone in `volumeUnit`. */
export function partAmount(amount: string, volumeUnit: VolumeUnit = DEFAULT_VOLUME_UNIT): { ml: number } | null {
	const text = amount.trim();
	const ml = recipeVolumeMl(isBareNumber(text) ? `${text} ${volumeUnit}` : text, volumeUnit);
	return ml === null ? null : { ml };
}

export function planLogging(
	lines: LoggingLines,
	sources: readonly StockSource[],
	selections: ReadonlyMap<number, LineSelection>,
	servings: number,
	volumeUnit: VolumeUnit = DEFAULT_VOLUME_UNIT,
	/** What you said is left in a source after pouring: **It's empty now**, or “How much is left now?”. */
	after: ReadonlyMap<string, StockAfter> = new Map(),
	/** A whole line's pour per serving as typed, by line: a range's starts at its midpoint. */
	amounts: ReadonlyMap<number, string> = new Map(),
): LoggingPlan {
	const pours: SelectedPour[] = [];
	const errors: string[] = [];
	let unselected = 0;
	const selected = new Map<string, StockSource>();
	const skipped = [...lines.skipped];
	for (const line of lines.counted) {
		const choice = selections.get(line.id);
		if (choice === SKIP_LINE) {
			skipped.push({ text: line.text, reason: 'Not subtracted' });
			continue;
		}
		const parts = Array.isArray(choice) ? choice : [{ path: choice ?? null, amount: '' }];
		let missing = false;
		for (const part of parts) {
			const source = sources.find((item) => item.note.path === part.path);
			if (!source) {
				missing = true;
				continue;
			}
			selected.set(source.note.path, source);
			// Checked even where nothing is subtracted: the daily entry gives this amount.
			const whole = Array.isArray(choice) ? undefined : amounts.get(line.id);
			if (whole !== undefined && !partAmount(whole, volumeUnit)) {
				errors.push(`${source.note.name}: Enter an amount in mL or oz.`);
				continue;
			}
			if (source.fields[PROP.stockTracking] === 'status') {
				skipped.push({ text: line.text, reason: `${source.note.name} isn’t tracked in mL` });
				continue;
			}
			const typed = Array.isArray(choice) ? part.amount : whole;
			if (typed === undefined) {
				pours.push({ path: source.note.path, ml: line.ml });
				continue;
			}
			const amount = partAmount(typed, volumeUnit);
			if (amount) pours.push({ path: source.note.path, ...amount });
			else errors.push(`${source.note.name}: Enter an amount in mL or oz.`);
		}
		if (missing) unselected++;
	}
	const plan = planDrawdown(sources, pours, servings, after);
	const alsoUsed = [
		...new Set(lines.skipped.flatMap((line) => (line.used && !selected.has(line.used) ? [line.used] : []))),
	];
	return {
		...plan,
		errors: [...errors, ...plan.errors],
		selected: [...selected.values()],
		alsoUsed,
		skipped,
		servings,
		unselected,
	};
}
