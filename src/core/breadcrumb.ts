import { pathIndex } from './relationships';
import type { CabinetNote, NoteKind } from './schema';

/**
 * The breadcrumb at the top of an ingredient note: the chain of notes above it, and what sits directly
 * under each, for its ▾ menus. Pure; the vault layer says which notes are kitchen staples. See
 * docs/hierarchy-view.md#the-breadcrumb.
 */

/** Notes that get a breadcrumb. */
export const BREADCRUMB_KINDS: readonly NoteKind[] = ['category', 'family', 'type', 'bottle', 'ingredient'];

/** Other stock providing more types than this shows the first few, then "and N more". */
export const MAX_TRAILS = 3;

export interface Breadcrumb {
	/** Each trail runs from the top down to the note itself, skipping levels that aren't there. */
	trails: CabinetNote[][];
	/** Trails left out past `MAX_TRAILS`. */
	more: number;
	/** A bottle or other stock with no type. */
	notClassified: boolean;
}

/** The note's breadcrumb, or null when it doesn't get one: a recipe, a kitchen staple, or no such note. */
export function breadcrumb(
	notes: readonly CabinetNote[],
	path: string,
	staples: ReadonlySet<string> = new Set(),
): Breadcrumb | null {
	const byPath = pathIndex(notes);
	const note = byPath.get(path);
	if (!note || !BREADCRUMB_KINDS.includes(note.kind) || staples.has(path)) return null;
	const trailsTo = (item: CabinetNote, seen: ReadonlySet<string>): CabinetNote[][] => {
		const parents = item.parents
			.filter((parent) => !seen.has(parent))
			.map((parent) => byPath.get(parent))
			.filter((parent): parent is CabinetNote => !!parent)
			.sort((left, right) => left.name.localeCompare(right.name));
		if (!parents.length) return [[item]];
		const next = new Set([...seen, item.path]);
		return parents.flatMap((parent) => trailsTo(parent, next).map((trail) => [...trail, item]));
	};
	const trails = trailsTo(note, new Set());
	const stock = note.kind === 'bottle' || note.kind === 'ingredient';
	return {
		trails: trails.slice(0, MAX_TRAILS),
		more: Math.max(0, trails.length - MAX_TRAILS),
		notClassified: stock && trails.length === 1 && trails[0]!.length === 1,
	};
}

const KIND_ORDER: Partial<Record<NoteKind, number>> = { family: 0, type: 1, bottle: 2, ingredient: 3 };

/**
 * The notes directly under `path`, as the hierarchy pane lists them: families, then types (a type's
 * subtypes), then bottles and other stock, each by name. Recipes and kitchen staples aren't included.
 */
export function childrenOf(
	notes: readonly CabinetNote[],
	path: string,
	staples: ReadonlySet<string> = new Set(),
): CabinetNote[] {
	return notes
		.filter((note) => note.kind !== 'recipe' && !staples.has(note.path) && note.parents.includes(path))
		.sort(
			(left, right) =>
				(KIND_ORDER[left.kind] ?? 9) - (KIND_ORDER[right.kind] ?? 9) ||
				left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }),
		);
}
