import assert from 'node:assert/strict';
import test from 'node:test';
import { breadcrumb, childrenOf } from '../src/core/breadcrumb';
import { buildHierarchy, filterHierarchy, GROUPS, hasRow, pathTo, rowSummary } from '../src/core/hierarchy';
import type { HierarchyRow, StockInfo } from '../src/core/hierarchy';
import type { CabinetNote, NoteKind } from '../src/core/schema';

function note(name: string, kind: NoteKind, parents: string[] = [], extra: Partial<CabinetNote> = {}): CabinetNote {
	return { name, path: `Cocktails/${kind}/${name}.md`, kind, parents, ...extra };
}
const spirit = note('Spirit', 'category');
const brandyFamily = note('Brandy Family', 'family', [spirit.path]);
const brandy = note('Brandy', 'type', [brandyFamily.path]);
const cognac = note('Cognac', 'type', [brandy.path], { aliases: ['Cognác'] });
const kirsch = note('Kirsch', 'type', [brandyFamily.path]);
const bitters = note('Bitters', 'family');
const specialty = note('Specialty Bitters', 'type', [bitters.path], { catchAll: true });
const loose = note('Loose Type', 'type');
const ferrand = note('Pierre Ferrand 1840', 'bottle', [cognac.path]);
const plainBrandy = note('Plain Brandy', 'bottle', [brandy.path]);
const lemonJuice = note('Lemon Juice', 'type', [loose.path.replace('Loose Type', 'nowhere')]);
const limeJuice = note('Lime Juice', 'type');
const citrus = note('Fresh Citrus', 'ingredient', [lemonJuice.path, limeJuice.path]);
const unfiled = note('Mystery Bottle', 'bottle');
const salt = note('Salt', 'ingredient');
const recipe = note('Sidecar', 'recipe');
const notes = [
	spirit,
	brandyFamily,
	brandy,
	cognac,
	kirsch,
	bitters,
	specialty,
	loose,
	ferrand,
	plainBrandy,
	lemonJuice,
	limeJuice,
	citrus,
	unfiled,
	salt,
	recipe,
];

const info = (text: string, stocked = false, staple = false): StockInfo => ({ text, stocked, staple });
const stock = new Map<string, StockInfo>([
	[ferrand.path, info('88% (660 mL)', true)],
	[plainBrandy.path, info('None')],
	[citrus.path, info('Have', true)],
	[unfiled.path, info('None')],
	[salt.path, info('Have', true, true)],
]);
// Sidecar names Cognac; another recipe names the family; a third names a bottle.
const recipeLinks = [[cognac.path], [brandyFamily.path], [ferrand.path, ferrand.path]];
const tree = buildHierarchy({ notes, stock, recipeLinks });

function find(rows: readonly HierarchyRow[], name: string): HierarchyRow | undefined {
	for (const row of rows) {
		if (row.name === name) return row;
		const found = find(row.children, name);
		if (found) return found;
	}
	return undefined;
}
const names = (rows: readonly HierarchyRow[]) => rows.map((row) => row.name);
const noteNames = (items: readonly CabinetNote[]) => items.map((item) => item.name);

void test('categories come first, then groups for whatever has no parent', () => {
	assert.deepEqual(names(tree), ['Spirit', GROUPS.noCategory, GROUPS.noFamily, GROUPS.notClassified]);
	assert.deepEqual(names(find(tree, GROUPS.noCategory)!.children), ['Bitters']);
	// A parent link to a note that doesn't exist counts as no parent.
	assert.deepEqual(names(find(tree, GROUPS.noFamily)!.children), ['Lemon Juice', 'Lime Juice', 'Loose Type']);
	assert.deepEqual(names(find(tree, GROUPS.notClassified)!.children), ['Mystery Bottle']);
});

void test('subtypes nest under their type, before its stock; kitchen staples and recipes are left out', () => {
	const brandyRow = find(tree, 'Brandy')!;
	assert.deepEqual(names(brandyRow.children), ['Cognac', 'Plain Brandy']);
	assert.equal(find(tree, 'Cognac')!.subtype, true);
	assert.equal(brandyRow.subtype, false);
	assert.equal(find(tree, 'Specialty Bitters')!.catchAll, true);
	assert.equal(find(tree, 'Salt'), undefined);
	assert.equal(find(tree, 'Sidecar'), undefined);
});

void test('other stock appears under each type it provides, naming the others', () => {
	const underLemon = find(find(tree, 'Lemon Juice')!.children, 'Fresh Citrus')!;
	const underLime = find(find(tree, 'Lime Juice')!.children, 'Fresh Citrus')!;
	assert.deepEqual(underLemon.alsoProvides, ['Lime Juice']);
	assert.deepEqual(underLime.alsoProvides, ['Lemon Juice']);
	assert.notEqual(underLemon.key, underLime.key);
});

void test('recipe counts include anything under the note, each recipe once', () => {
	assert.equal(find(tree, 'Pierre Ferrand 1840')!.recipes, 1);
	assert.equal(find(tree, 'Cognac')!.recipes, 2);
	assert.equal(find(tree, 'Brandy')!.recipes, 2);
	assert.equal(find(tree, 'Brandy Family')!.recipes, 3);
	assert.equal(find(tree, 'Kirsch')!.recipes, 0);
});

void test('summaries count types and stocked types, a type’s stock and recipes, and stock amounts', () => {
	assert.equal(rowSummary(find(tree, 'Spirit')!), '3 types · 1 stocked');
	assert.equal(rowSummary(find(tree, 'Brandy')!), '1 subtype · 1 bottle · 2 recipes');
	assert.equal(rowSummary(find(tree, 'Kirsch')!), '—');
	assert.equal(rowSummary(find(tree, 'Pierre Ferrand 1840')!), '88% (660 mL) · 1 recipe');
	assert.equal(rowSummary(find(tree, 'Lime Juice')!), '1 other stock');
	assert.equal(rowSummary(find(tree, GROUPS.notClassified)!), '1 note');
	// Fresh Citrus appears under two types but counts each type once.
	assert.equal(rowSummary(find(tree, GROUPS.noFamily)!), '3 types · 2 stocked');
});

void test('Stocked keeps stocked types, their stocked stock, and their parents', () => {
	const { rows } = filterHierarchy(tree, { show: 'stocked', text: '' });
	assert.deepEqual(names(rows), ['Spirit', GROUPS.noFamily]);
	assert.deepEqual(names(find(rows, 'Brandy Family')!.children), ['Brandy']);
	// Brandy itself has nothing in stock, but its subtype does.
	assert.deepEqual(names(find(rows, 'Brandy')!.children), ['Cognac']);
	assert.deepEqual(names(find(rows, 'Cognac')!.children), ['Pierre Ferrand 1840']);
	// Summaries still describe the whole cabinet, not what the filter left.
	assert.equal(find(rows, 'Spirit')!.summary, '3 types · 1 stocked');
	assert.equal(find(rows, 'Brandy')!.summary, '1 subtype · 1 bottle · 2 recipes');
});

void test('Used by recipes keeps types recipes call for, with all their stock', () => {
	const { rows } = filterHierarchy(tree, { show: 'used', text: '' });
	assert.deepEqual(names(rows), ['Spirit']);
	assert.deepEqual(names(find(rows, 'Brandy')!.children), ['Cognac', 'Plain Brandy']);
	assert.equal(find(rows, 'Kirsch'), undefined);
});

void test('text matches names and aliases, keeps what is under a match, and expands its parents', () => {
	const result = filterHierarchy(tree, { show: 'all', text: 'cognac' });
	assert.deepEqual(names(result.rows), ['Spirit']);
	assert.deepEqual(names(find(result.rows, 'Cognac')!.children), ['Pierre Ferrand 1840']);
	assert.deepEqual(names(find(result.rows, 'Brandy')!.children), ['Cognac']);
	const spiritKey = find(tree, 'Spirit')!.key;
	const brandyKey = find(tree, 'Brandy')!.key;
	assert.ok(result.expand.has(spiritKey) && result.expand.has(brandyKey));
	assert.ok(!result.expand.has(find(tree, 'Cognac')!.key));
	assert.ok(result.matches.has(find(tree, 'Cognac')!.key));
	// Accents fold, so the alias matches plain text too.
	assert.equal(filterHierarchy(tree, { show: 'all', text: 'COGNÁC' }).matches.size, 1);
	assert.equal(filterHierarchy(tree, { show: 'all', text: 'nothing like it' }).rows.length, 0);
});

void test('a breadcrumb runs from the top down to the note, skipping missing levels', () => {
	const trail = (path: string) => breadcrumb(notes, path)!.trails.map((items) => noteNames(items));
	assert.deepEqual(trail(ferrand.path), [['Spirit', 'Brandy Family', 'Brandy', 'Cognac', 'Pierre Ferrand 1840']]);
	assert.deepEqual(trail(specialty.path), [['Bitters', 'Specialty Bitters']]);
	assert.deepEqual(trail(spirit.path), [['Spirit']]);
	assert.equal(breadcrumb(notes, ferrand.path)!.notClassified, false);
	assert.equal(breadcrumb(notes, unfiled.path)!.notClassified, true);
	// A type with no family is just itself, not "Not classified".
	assert.equal(breadcrumb(notes, limeJuice.path)!.notClassified, false);
});

void test('other stock gets a trail per type it provides, up to three', () => {
	assert.deepEqual(
		breadcrumb(notes, citrus.path)!.trails.map((items) => noteNames(items)),
		[
			['Lemon Juice', 'Fresh Citrus'],
			['Lime Juice', 'Fresh Citrus'],
		],
	);
	const many = ['A', 'B', 'C', 'D', 'E'].map((name) => note(`${name} Juice`, 'type'));
	const lots = note(
		'Lots',
		'ingredient',
		many.map((type) => type.path),
	);
	const crumb = breadcrumb([...many, lots], lots.path)!;
	assert.equal(crumb.trails.length, 3);
	assert.equal(crumb.more, 2);
});

void test('recipes and kitchen staples get no breadcrumb', () => {
	assert.equal(breadcrumb(notes, recipe.path), null);
	assert.equal(breadcrumb(notes, salt.path, new Set([salt.path])), null);
	assert.equal(breadcrumb(notes, 'Cocktails/nowhere.md'), null);
});

void test('children are families, then types, then stock, without staples or recipes', () => {
	assert.deepEqual(noteNames(childrenOf(notes, brandy.path)), ['Cognac', 'Plain Brandy']);
	assert.deepEqual(noteNames(childrenOf(notes, brandyFamily.path)), ['Brandy', 'Kirsch']);
	const withStaple = note('Pinch', 'ingredient', [kirsch.path]);
	assert.deepEqual(childrenOf([...notes, withStaple], kirsch.path, new Set([withStaple.path])), []);
});

void test('pathTo finds the rows down to a note, and hasRow says whether a filter kept it', () => {
	const rows = pathTo(tree, ferrand.path)!;
	assert.deepEqual(names(rows), ['Spirit', 'Brandy Family', 'Brandy', 'Cognac', 'Pierre Ferrand 1840']);
	// Stock under several types is found under the first.
	assert.deepEqual(names(pathTo(tree, citrus.path)!), [GROUPS.noFamily, 'Lemon Juice', 'Fresh Citrus']);
	assert.equal(pathTo(tree, recipe.path), null);
	const kirschKey = pathTo(tree, kirsch.path)!.at(-1)!.key;
	assert.ok(hasRow(tree, kirschKey));
	assert.ok(!hasRow(filterHierarchy(tree, { show: 'stocked', text: '' }).rows, kirschKey));
});
