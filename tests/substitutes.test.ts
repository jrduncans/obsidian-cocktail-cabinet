import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveRecipe } from '../src/core/availability';
import { describeLine } from '../src/core/availability-lists';
import { classifyLoggingLines, isNamedSubstitute } from '../src/core/logging-lines';
import { stockSnapshot } from '../src/core/logging-stock';
import { planFieldEdit } from '../src/core/note-edit';
import { DEFAULT_RESTOCK } from '../src/core/restock';
import { PROP } from '../src/core/schema';
import type { CabinetNote, NoteKind } from '../src/core/schema';

function note(name: string, kind: NoteKind, parents: string[] = [], extra: Partial<CabinetNote> = {}): CabinetNote {
	return { name, path: `Cocktails/${kind}/${name}.md`, kind, parents, ...extra };
}
const anise = note('Anise Spirit', 'family');
const herbsaint = note('Herbsaint', 'type', [anise.path]);
const pastis = note('Pastis', 'type', [anise.path], { substitutes: [herbsaint.path] });
const absinthe = note('Absinthe', 'type', [anise.path], { substitutes: [pastis.path] });
const pernod = note('Pernod', 'bottle', [pastis.path]);
const legendre = note('Legendre', 'bottle', [herbsaint.path]);
const green = note('Green Absinthe', 'bottle', [absinthe.path]);
const notes = [anise, herbsaint, pastis, absinthe, pernod, legendre, green];

const resolve = (link: string) => notes.find((item) => item.name === link.split('|')[0])?.path ?? null;
const stock = (target: CabinetNote, open = 300) =>
	stockSnapshot(target, {
		[PROP.kind]: 'bottle',
		[PROP.stockTracking]: 'volume',
		[PROP.open]: open,
		[PROP.volume]: 750,
	});
const recipe = (link: string) => `### Ingredients\n- 5 ml [[${link}]]`;
const check = (link: string, sources = [stock(pernod)]) =>
	resolveRecipe(recipe(link), { notes, sources, resolve, thresholds: DEFAULT_RESTOCK });
const log = (link: string, sources = [stock(pernod)]) =>
	classifyLoggingLines(recipe(link), notes, sources, resolve).counted[0]!;

void test('a named substitute is offered for a type and its bottles, one way and without chains', () => {
	assert.ok(isNamedSubstitute(notes, pernod, absinthe));
	assert.ok(isNamedSubstitute(notes, pernod, green));
	assert.ok(!isNamedSubstitute(notes, green, pastis));
	assert.ok(!isNamedSubstitute(notes, legendre, absinthe), 'a substitute’s own substitutes don’t count');
	assert.ok(!isNamedSubstitute(notes, pernod, anise));
});

void test('What can I make? reports a named substitute, never as Have, and only when nothing fits', () => {
	const result = check('Absinthe');
	assert.equal(result.status, 'substitute');
	assert.equal(
		describeLine(result.lines[0]!, (path) => notes.find((item) => item.path === path)!.name),
		'Substitute: Pernod for Absinthe',
	);
	assert.equal(check('Absinthe', [stock(pernod), stock(green)]).status, 'can-make');
	assert.equal(check('Absinthe', [stock(pernod), stock(green, 0)]).status, 'substitute');
	assert.equal(check('Absinthe', [stock(pernod, 0)]).status, 'missing-one');
	assert.equal(check('Pastis', [stock(green)]).status, 'missing-one');
	assert.equal(check('Absinthe', [stock(legendre)]).status, 'missing-one');
});

void test('logging offers a named substitute without selecting it, and not beside a bottle that fits', () => {
	const line = log('Absinthe');
	assert.deepEqual(line.candidates, []);
	assert.deepEqual(line.alternatives, [pernod.path]);
	assert.equal(line.alternativesLabel, 'Substitutes');
	assert.equal(line.initialSelection, null);
	const owned = log('Absinthe', [stock(pernod), stock(green)]);
	assert.deepEqual(owned.alternatives, []);
	assert.equal(owned.alternativesLabel, undefined);
	assert.equal(owned.initialSelection, green.path);
});

void test('editing a type sets its substitutes, and clearing them saves an empty list', () => {
	const link = '[[Cocktails/Types/Pastis|Pastis]]';
	assert.deepEqual(planFieldEdit('type', {}, { substitutes: [link] }), { [PROP.substitutes]: [link] });
	assert.deepEqual(planFieldEdit('type', { [PROP.substitutes]: [link] }, { substitutes: [link] }), {});
	assert.deepEqual(planFieldEdit('type', { [PROP.substitutes]: [link] }, { substitutes: [] }), {
		[PROP.substitutes]: [],
	});
	assert.deepEqual(planFieldEdit('type', {}, { substitutes: [] }), {});
});
