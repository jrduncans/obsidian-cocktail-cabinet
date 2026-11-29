import { pathIndex } from './relationships';
import type { CabinetNote, NoteKind } from './schema';

/**
 * The ingredient hierarchy as a tree for the hierarchy pane: categories, families, types, subtypes, then
 * stock, with groups at the end for what has no parent. Pure, so the vault layer reads stock and recipe
 * links and this decides the shape. See docs/hierarchy-view.md.
 */

/** What the pane knows about one bottle or other stock. */
export interface StockInfo {
	/** In the Stock view's wording: "88% (660 mL)", "Have", "None". */
	text: string;
	/** Have or Low, or a positive amount: the In stock rule. */
	stocked: boolean;
	/** Kitchen staples aren't part of the hierarchy. */
	staple: boolean;
}

export interface HierarchyInput {
	notes: readonly CabinetNote[];
	/** By path, for every bottle and other stock. */
	stock: ReadonlyMap<string, StockInfo>;
	/** Each recipe's Ingredients links, resolved to note paths. */
	recipeLinks: readonly (readonly string[])[];
}

export const GROUPS = {
	noCategory: 'No category',
	noFamily: 'No family',
	notClassified: 'Not classified',
} as const;
export type GroupName = (typeof GROUPS)[keyof typeof GROUPS];

export interface HierarchyRow {
	/** Unique in the tree: stock providing several types appears under each, so a path alone isn't. */
	key: string;
	/** Undefined for a group. */
	path?: string;
	name: string;
	kind: NoteKind | 'group';
	aliases: readonly string[];
	subtype: boolean;
	catchAll: boolean;
	/** Other stock under one of several types it provides: the others' names. */
	alsoProvides: readonly string[];
	/** Stock rows: the amount in words. */
	stockText?: string;
	/** A stock row in stock, or a type with stock in stock directly under it. */
	stocked: boolean;
	/** Recipes that call for this note or anything under it, as the note's Recipes section counts them. */
	recipes: number;
	/** `rowSummary` of the whole tree, so a filter doesn't change what a row says about the cabinet. */
	summary: string;
	children: HierarchyRow[];
}

const KIND_ORDER: Partial<Record<NoteKind, number>> = { category: 0, family: 1, type: 2, bottle: 3, ingredient: 4 };
const isStock = (kind: HierarchyRow['kind']) => kind === 'bottle' || kind === 'ingredient';

function byKindThenName(left: CabinetNote, right: CabinetNote): number {
	return (
		(KIND_ORDER[left.kind] ?? 9) - (KIND_ORDER[right.kind] ?? 9) ||
		left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
	);
}

export function buildHierarchy(input: HierarchyInput): HierarchyRow[] {
	const byPath = pathIndex(input.notes);
	const shown = input.notes.filter(
		(note) => note.kind !== 'recipe' && !(isStock(note.kind) && input.stock.get(note.path)?.staple),
	);
	const children = new Map<string, CabinetNote[]>();
	for (const note of shown)
		for (const parent of note.parents) {
			if (!byPath.has(parent)) continue;
			const list = children.get(parent) ?? [];
			list.push(note);
			children.set(parent, list);
		}
	for (const list of children.values()) list.sort(byKindThenName);

	// Recipes calling for each note: linked directly, or through anything under it. One pass: each recipe
	// counts once for every note its links sit under.
	const counts = new Map<string, number>();
	for (const links of input.recipeLinks) {
		const reached = new Set<string>();
		const pending = links.filter((path) => byPath.has(path));
		while (pending.length) {
			const path = pending.pop()!;
			if (reached.has(path)) continue;
			reached.add(path);
			pending.push(...(byPath.get(path)?.parents ?? []));
		}
		for (const path of reached) counts.set(path, (counts.get(path) ?? 0) + 1);
	}
	const recipeCount = (path: string) => counts.get(path) ?? 0;

	const row = (note: CabinetNote, parentKey: string, parent?: CabinetNote): HierarchyRow => {
		const key = `${parentKey}/${note.path}`;
		const stock = input.stock.get(note.path);
		const kids = (children.get(note.path) ?? []).map((child) => row(child, key, note));
		const otherTypes =
			note.kind === 'ingredient' && parent
				? note.parents.filter((path) => path !== parent.path && byPath.get(path)?.kind === 'type')
				: [];
		return {
			key,
			path: note.path,
			name: note.name,
			kind: note.kind,
			aliases: note.aliases ?? [],
			subtype: note.kind === 'type' && note.parents.some((path) => byPath.get(path)?.kind === 'type'),
			catchAll: note.catchAll === true,
			alsoProvides: otherTypes.map((path) => byPath.get(path)!.name),
			...(stock && isStock(note.kind) ? { stockText: stock.text } : {}),
			stocked: isStock(note.kind)
				? stock?.stocked === true
				: note.kind === 'type' && kids.some((kid) => isStock(kid.kind) && kid.stocked),
			recipes: recipeCount(note.path),
			summary: '',
			children: kids,
		};
	};

	const hasParent = (note: CabinetNote) => note.parents.some((path) => byPath.has(path));
	const orphans = (kinds: readonly NoteKind[]) =>
		shown.filter((note) => kinds.includes(note.kind) && !hasParent(note)).sort(byKindThenName);
	const group = (name: GroupName, notes: CabinetNote[]): HierarchyRow[] => {
		if (!notes.length) return [];
		const key = `group:${name}`;
		const kids = notes.map((note) => row(note, key));
		return [
			{
				key,
				name,
				kind: 'group',
				aliases: [],
				subtype: false,
				catchAll: false,
				alsoProvides: [],
				stocked: false,
				recipes: 0,
				summary: '',
				children: kids,
			},
		];
	};

	const rows = [
		...orphans(['category']).map((note) => row(note, '')),
		...group(GROUPS.noCategory, orphans(['family'])),
		...group(GROUPS.noFamily, orphans(['type'])),
		...group(GROUPS.notClassified, orphans(['bottle', 'ingredient'])),
	];
	const summarize = (item: HierarchyRow) => {
		item.summary = rowSummary(item);
		item.children.forEach(summarize);
	};
	rows.forEach(summarize);
	return rows;
}

/** Every type in a subtree, subtypes included, each once (stock under several types doesn't repeat them). */
function typesIn(row: HierarchyRow): HierarchyRow[] {
	const found = new Map<string, HierarchyRow>();
	const visit = (item: HierarchyRow) => {
		if (item.kind === 'type' && item.path) found.set(item.path, item);
		item.children.forEach(visit);
	};
	row.children.forEach(visit);
	return [...found.values()];
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The muted text after a row's name: counts for groupings, stock and recipes for a type, the amount for stock. */
export function rowSummary(row: HierarchyRow): string {
	if (isStock(row.kind)) {
		const parts = [row.stockText ?? ''];
		if (row.recipes) parts.push(plural(row.recipes, 'recipe'));
		return parts.filter(Boolean).join(' · ');
	}
	if (row.kind === 'type') {
		const bottles = row.children.filter((kid) => kid.kind === 'bottle').length;
		const other = row.children.filter((kid) => kid.kind === 'ingredient').length;
		const subtypes = row.children.filter((kid) => kid.kind === 'type').length;
		const parts = [
			...(subtypes ? [plural(subtypes, 'subtype')] : []),
			...(bottles ? [plural(bottles, 'bottle')] : []),
			...(other ? [`${other} other stock`] : []),
			...(row.recipes ? [plural(row.recipes, 'recipe')] : []),
		];
		return parts.join(' · ') || '—';
	}
	const types = typesIn(row);
	if (!types.length) {
		const stock = row.children.filter((kid) => isStock(kid.kind));
		return stock.length ? plural(stock.length, 'note') : '—';
	}
	const stocked = types.filter((type) => type.stocked).length;
	return `${plural(types.length, 'type')}${stocked ? ` · ${stocked} stocked` : ''}`;
}

export const SHOW = { all: 'All', stocked: 'Stocked', used: 'Used by recipes' } as const;
export type ShowFilter = keyof typeof SHOW;

export interface HierarchyFilter {
	show: ShowFilter;
	/** Matches names and aliases, ignoring case. */
	text: string;
}

export interface FilteredHierarchy {
	rows: HierarchyRow[];
	/** Rows to expand so every text match is visible: the matches' parents. */
	expand: Set<string>;
	/** Rows whose name or an alias matched the text. */
	matches: Set<string>;
}

function fold(value: string): string {
	return value
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();
}

/**
 * Keep the rows that match Show, and their parents. **Stocked** keeps types with stock in stock and that
 * stock; **Used by recipes** keeps types recipes call for, with all their stock. A text match keeps the
 * row with everything under it that Show allows, and expands its parents.
 */
export function filterHierarchy(rows: readonly HierarchyRow[], filter: HierarchyFilter): FilteredHierarchy {
	const text = fold(filter.text.trim());
	const expand = new Set<string>();
	const matches = new Set<string>();

	const showMatch = (row: HierarchyRow, parentMatched: boolean): boolean => {
		if (filter.show === 'all') return true;
		if (filter.show === 'stocked') return (row.kind === 'type' || isStock(row.kind)) && row.stocked;
		return ((row.kind === 'type' || isStock(row.kind)) && row.recipes > 0) || (isStock(row.kind) && parentMatched);
	};
	const textMatch = (row: HierarchyRow) =>
		!!text && row.kind !== 'group' && [row.name, ...row.aliases].some((name) => fold(name).includes(text));

	// `inMatch`: under a text match, so text no longer narrows.
	const prune = (row: HierarchyRow, parentShown: boolean, inMatch: boolean): HierarchyRow | null => {
		const shownHere = showMatch(row, parentShown);
		const matchedHere = textMatch(row);
		if (matchedHere) matches.add(row.key);
		const kids = row.children
			.map((kid) => prune(kid, shownHere, inMatch || matchedHere))
			.filter((kid): kid is HierarchyRow => kid !== null);
		const textOk = !text || inMatch || matchedHere;
		if (!(shownHere && textOk) && !kids.length) return null;
		if (text && kids.some((kid) => matches.has(kid.key) || expand.has(kid.key))) expand.add(row.key);
		return { ...row, children: kids };
	};

	return {
		rows: rows.map((row) => prune(row, false, false)).filter((row): row is HierarchyRow => row !== null),
		expand,
		matches,
	};
}

/** The rows from the top down to the first row for `path` (stock under several types is under the first), or null. */
export function pathTo(rows: readonly HierarchyRow[], path: string): HierarchyRow[] | null {
	for (const row of rows) {
		if (row.path === path) return [row];
		const below = pathTo(row.children, path);
		if (below) return [row, ...below];
	}
	return null;
}

/** Whether a row with `key` is in the tree. */
export function hasRow(rows: readonly HierarchyRow[], key: string): boolean {
	return rows.some((row) => row.key === key || hasRow(row.children, key));
}
