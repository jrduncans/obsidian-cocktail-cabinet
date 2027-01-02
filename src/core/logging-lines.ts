import { readLine } from './line-reading';
import { DEFAULT_VOLUME_UNIT } from './recipe-amount';
import type { VolumeUnit } from './recipe-amount';
import { isWithin, parentType, pathIndex, swapTypes } from './relationships';
import { PROP } from './schema';
import type { CabinetNote } from './schema';
import { isStocked } from './logging-stock';
import type { StockSource } from './logging-stock';
import { ingredientLines } from './unlinked-lines';

export interface CountedLine {
	id: number;
	text: string;
	/** The pour per serving; a range's midpoint, which the review lets you change; 0 for a top, whose typed amount is the pour. */
	ml: number;
	/** A range's ends per serving, as in `1–2 oz`. */
	range?: { lowMl: number; highMl: number };
	targets: string[];
	candidates: string[];
	/** Stocked likely substitutes (`lesserType`, `isNamedSubstitute`): offered, never preselected. */
	alternatives: string[];
	/** Heading for `alternatives`, such as "Other Amaro", or "Substitutes" when a type names them. */
	alternativesLabel?: string;
	/** Candidates reached through a subtype of a linked type, listed after the type's own bottles under the subtype's name. */
	candidateGroups?: { label: string; paths: string[] }[];
	initialSelection: string | null;
}
export interface SkippedLine {
	/** The line's number in the note, for a line read from the recipe; absent for one a selection skips. */
	id?: number;
	text: string;
	reason: string;
	/** The one source the line clearly uses though nothing is subtracted (status-tracked, or no mL amount), for last used. */
	used?: string;
	/** An unlinked measured line or a broken link, which logging offers to link: its line in the note, as written. */
	link?: { line: number; raw: string };
	/** A top with no amount: what the line is once you enter one (`withTopUps`). */
	measured?: CountedLine | SkippedLine;
}
/** Selection value for a line the user chose not to subtract. */
export const SKIP_LINE = '__skip__';
export interface LoggingLines {
	counted: CountedLine[];
	skipped: SkippedLine[];
}

/** The lines with each top you've entered an amount for read as any measured line, in the recipe's order. */
export function withTopUps(lines: LoggingLines, amounts: ReadonlyMap<number, string>): LoggingLines {
	const counted = [...lines.counted];
	const skipped: SkippedLine[] = [];
	for (const line of lines.skipped) {
		const read = line.id !== undefined && amounts.has(line.id) ? (line.measured ?? line) : line;
		if ('ml' in read) counted.push(read);
		else skipped.push(read);
	}
	return { counted: counted.sort((a, b) => a.id - b.id), skipped };
}

/** Stocked in mL, or tracked by status as Have or Low. */
export const inStock = (source: StockSource) =>
	isStocked(source) ||
	(source.fields[PROP.stockTracking] === 'status' &&
		['Have', 'Low'].includes(String(source.fields[PROP.availability])));

/** The types two bottles share. */
function sharedTypes(notes: readonly CabinetNote[], source: CabinetNote, target: CabinetNote): CabinetNote[] {
	if (source.kind !== 'bottle' || target.kind !== 'bottle' || source.path === target.path) return [];
	return target.parents
		.filter((path) => source.parents.includes(path))
		.flatMap((path) => pathIndex(notes).get(path) ?? []);
}

/**
 * A named bottle widens only to bottles with its explicitly assigned type, unless that type is a catch-all,
 * and to bottles of its type's subtypes: a bonded bourbon fits a line naming any bourbon bottle.
 */
export function fitsLine(notes: readonly CabinetNote[], source: CabinetNote, target: CabinetNote): boolean {
	if (source.path === target.path) return true;
	if (target.kind === 'bottle') {
		if (source.kind !== 'bottle') return false;
		const swaps = swapTypes(pathIndex(notes), source);
		return target.parents.some((parent) => swaps.includes(parent));
	}
	if (target.kind === 'ingredient') return false;
	return isWithin(notes, source.path, target.path);
}

/**
 * The type making a source a likely substitute, not an assumed one: a named bottle's catch-all type
 * (Averna for Meletti), or the parent of a subtype the line names (a plain bourbon for Bonded Bourbon).
 */
export function lesserType(
	notes: readonly CabinetNote[],
	source: CabinetNote,
	target: CabinetNote,
): CabinetNote | undefined {
	const catchAll = sharedTypes(notes, source, target).find((type) => type.catchAll);
	if (catchAll) return catchAll;
	const byPath = pathIndex(notes);
	const subtype =
		target.kind === 'type' ? target : target.kind === 'bottle' ? byPath.get(target.parents[0] ?? '') : undefined;
	const parent = parentType(byPath, subtype);
	return parent && source.kind === 'bottle' && isWithin(notes, source.path, parent.path) ? parent : undefined;
}

/**
 * Whether a source is of a type that the line's type names as a substitute (Pernod, a pastis, for Absinthe).
 * A line naming a bottle uses its type's list. One way, and a substitute's own substitutes don't count.
 */
export function isNamedSubstitute(notes: readonly CabinetNote[], source: CabinetNote, target: CabinetNote): boolean {
	const byPath = pathIndex(notes);
	const type = target.kind === 'bottle' ? byPath.get(target.parents[0] ?? '') : target;
	return (type?.kind === 'type' ? (type.substitutes ?? []) : []).some(
		(path) => byPath.get(path)?.kind === 'type' && isWithin(notes, source.path, path),
	);
}

export function classifyLoggingLines(
	content: string,
	notes: readonly CabinetNote[],
	sources: readonly StockSource[],
	resolve: (link: string) => string | null,
	volumeUnit: VolumeUnit = DEFAULT_VOLUME_UNIT,
): LoggingLines {
	const counted: CountedLine[] = [],
		skipped: SkippedLine[] = [];
	for (const { line: id, raw, text } of ingredientLines(content)) {
		const links = [...text.matchAll(/\[\[([^\]]+)\]\]/g)];
		const targets = [
			...new Set(
				links.flatMap((match) => {
					const path = resolve(match[1]!);
					const note = notes.find((item) => item.path === path && item.kind !== 'recipe');
					return note ? [note.path] : [];
				}),
			),
		];
		const reading = readLine(text, volumeUnit);
		// Dashes are too small to matter to stock, and a top's pour would be a guess until you enter it.
		const pour = reading.shape === 'measured' || reading.shape === 'range' ? reading.ml : null;
		const range = reading.shape === 'range' ? { lowMl: reading.lowMl, highMl: reading.highMl } : undefined;
		const unsubtracted =
			reading.shape === 'dash'
				? 'Too small to matter'
				: reading.shape === 'top'
					? 'No amount given'
					: 'No mL or oz amount';
		const link = { line: id, raw };
		const place = (ml: number | null): CountedLine | SkippedLine => {
			if (!links.length) return { id, text, reason: 'Not linked', ...(ml === null ? {} : { link }) };
			if (!targets.length) return { id, text, reason: 'Link not found', link };
			const linked = targets.map((path) => notes.find((note) => note.path === path)!);
			const matching = sources.filter((source) => linked.some((target) => fitsLine(notes, source.note, target)));
			const lesser = sources
				.filter((source) => !matching.includes(source))
				.flatMap((source) => {
					const type = linked.map((target) => lesserType(notes, source.note, target)).find(Boolean);
					return type && isStocked(source) ? [{ path: source.note.path, type }] : [];
				});
			// Substitutes a type names are only for when nothing that fits is in stock.
			const named = matching.some(inStock)
				? []
				: sources.filter(
						(source) =>
							isStocked(source) &&
							!matching.includes(source) &&
							!lesser.some((item) => item.path === source.note.path) &&
							linked.some((target) => isNamedSubstitute(notes, source.note, target)),
					);
			const alternatives = [...lesser.map((item) => item.path), ...named.map((source) => source.note.path)];
			const alternativesLabel = named.length
				? 'Substitutes'
				: lesser.length
					? `Other ${lesser[0]!.type.name}`
					: undefined;
			// A named bottle or other stock, else the only source that fits.
			const namedSource = linked.filter((target) => target.kind === 'bottle' || target.kind === 'ingredient');
			const used =
				namedSource.length === 1
					? namedSource[0]!.path
					: !namedSource.length && matching.length === 1
						? matching[0]!.note.path
						: undefined;
			const withUse = (line: SkippedLine): SkippedLine => (used ? { ...line, used } : line);
			if (ml === null) return withUse({ id, text, reason: unsubtracted });
			if (matching.length && matching.every((source) => source.fields[PROP.stockTracking] === 'status'))
				return withUse({ id, text, reason: 'Not tracked in mL' });
			// A type line lists its own bottles first, then each subtype's under the subtype's name.
			const byPath = new Map(notes.map((note) => [note.path, note]));
			const subtypeOf = (path: string) => {
				const type = byPath.get(byPath.get(path)?.parents[0] ?? '');
				const parent = parentType(byPath, type);
				return parent && linked.some((target) => target.path === parent.path) ? type : undefined;
			};
			const stocked = matching.filter(isStocked).map((source) => source.note.path);
			const groups = new Map<string, string[]>();
			for (const path of stocked) {
				const type = subtypeOf(path);
				if (type) groups.set(type.name, [...(groups.get(type.name) ?? []), path]);
			}
			const own = stocked.filter((path) => !subtypeOf(path));
			const candidates = [...own, ...[...groups.values()].flat()];
			const namedTargets = linked.filter(
				(target) =>
					(target.kind === 'bottle' || target.kind === 'ingredient') && candidates.includes(target.path),
			);
			return {
				id,
				text,
				ml,
				...(range ? { range } : {}),
				targets,
				candidates,
				alternatives,
				...(alternativesLabel ? { alternativesLabel } : {}),
				...(groups.size ? { candidateGroups: [...groups].map(([label, paths]) => ({ label, paths })) } : {}),
				// Nothing in the cabinet stocks this (e.g. fresh juice): default to not subtracting, still adjustable.
				// Likely substitutes are never chosen for you, even when the named bottle is out.
				// A plain type line means a plain bottle: its one own bottle wins over subtype bottles.
				initialSelection:
					!matching.length && !alternatives.length
						? SKIP_LINE
						: namedTargets.length === 1
							? namedTargets[0]!.path
							: own.length === 1
								? own[0]!
								: candidates.length === 1
									? candidates[0]!
									: null,
			};
		};
		const line = place(pour);
		if ('ml' in line) counted.push(line);
		else skipped.push(reading.shape === 'top' ? { ...line, measured: place(0) } : line);
	}
	return { counted, skipped };
}
