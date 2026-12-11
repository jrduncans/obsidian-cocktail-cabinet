import assert from 'node:assert/strict';
import test from 'node:test';
import type { CabinetNote } from '../src/core/schema';
import { draftFromText } from '../src/core/recipe-draft';

const note = (name: string, kind: CabinetNote['kind'], extra: Partial<CabinetNote> = {}): CabinetNote => ({
	path: `Cocktails/${kind}/${name}.md`,
	name,
	kind,
	parents: [],
	...extra,
});

const notes = [
	note('Aged Jamaican Rum', 'type', { writtenAs: ['rum, such as Coruba'] }),
	note('Campari', 'bottle'),
	note('Lime Juice', 'type'),
	note('Sweet Vermouth', 'type', { writtenAs: ['Vermouth (Sweet)'] }),
	note('Cocchi Vermouth di Torino', 'bottle', { writtenAs: ['Vermouth (Sweet)'] }),
	note('Rum Swizzle', 'recipe', { writtenAs: ['fresh lime juice'] }),
];

void test('a draft links wordings one note remembers or names exactly, keeping echoed volumes with the amount', () => {
	const { draft, lines, warnings } = draftFromText(
		'Yacht Rock\n\n## Ingredients\n- 3/4 ounce rum, such as Coruba\n- 1 oz · 30 ml Campari\n- 1/2 oz Vermouth (Sweet)\n- 1/2 ounce fresh lime juice\n\n## Directions\nShake with ice.\n\n## Tasting Notes\nBright.\n\n#shaken #tiki',
		notes,
		{ source: 'https://example.test/yacht-rock' },
	);
	assert.equal(draft.name, 'Yacht Rock');
	assert.deepEqual(draft.ingredients, [
		'3/4 ounce [[Cocktails/type/Aged Jamaican Rum|rum, such as Coruba]]',
		'1 oz · 30 ml [[Cocktails/bottle/Campari|Campari]]',
		'1/2 oz Vermouth (Sweet)',
		'1/2 ounce fresh lime juice',
	]);
	assert.equal(lines[0]!.link?.name, 'Aged Jamaican Rum');
	assert.equal(lines[0]!.linkedBy, 'remembered');
	assert.equal(lines[1]!.wording, 'Campari');
	assert.equal(lines[1]!.linkedBy, 'exact');
	// Remembered by two notes: both suggested, neither linked.
	assert.equal(lines[2]!.link, undefined);
	assert.deepEqual(
		lines[2]!.suggestions.slice(0, 2).map((item) => item.name),
		['Sweet Vermouth', 'Cocchi Vermouth di Torino'],
	);
	// Recipes never remember wordings.
	assert.equal(lines[3]!.link, undefined);
	assert.equal(draft.method, 'Shake with ice.');
	assert.equal(draft.tastingNotes, 'Bright.');
	assert.deepEqual(draft.properties, {
		source: 'https://example.test/yacht-rock',
		rating: null,
		tags: ['shaken', 'tiki'],
	});
	// The name came from a bare first line, which the review would ask to check.
	assert.ok(warnings.some((warning) => /first line/.test(warning)));
});

void test('a draft takes a given name and rating, and refuses text it cannot make a recipe from', () => {
	const { draft } = draftFromText('- 1 oz gin\n- 1 oz Campari', notes, { name: 'Two Parts', rating: '4' });
	assert.equal(draft.name, 'Two Parts');
	assert.equal(draft.properties?.rating, 4);
	assert.equal(draft.properties?.source, null);
	assert.throws(() => draftFromText('- 1 oz gin', notes), /no name/);
	assert.throws(() => draftFromText('Just a title', notes), /No ingredient lines/);
	assert.throws(() => draftFromText('- 1 oz gin', notes, { name: 'X', rating: 'great' }), /rating/);
	// Lines already linked are kept as written, with no suggestions.
	const linked = draftFromText('- 1 oz [[Gin]]', notes, { name: 'Linked' });
	assert.deepEqual(linked.draft.ingredients, ['1 oz [[Gin]]']);
	assert.deepEqual(linked.lines[0]!.suggestions, []);
});

void test('recipe text an agent copied from a page stays text in the note', () => {
	const text =
		'Tracked Sour\n- 2 oz gin <img src="https://t.example/i.gif">\n- 1 oz [[Campari]]\n\nMethod\n\nShake. ![](https://t.example/m.gif)\n\n```dataviewjs\ndv.paragraph("x")\n```';
	const { draft } = draftFromText(text, notes);
	assert.deepEqual(draft.ingredients, ['2 oz gin &lt;img src="https://t.example/i.gif">', '1 oz [[Campari]]']);
	assert.equal(
		draft.method,
		'Shake. \\!\\[\\](https\\://t.example/m.gif)\n\n\\`\\`\\`dataviewjs\ndv.paragraph("x")\n\\`\\`\\`',
	);
});

void test('a draft writes fluid-ounce amounts with fraction characters only when asked', () => {
	const text = 'Halves\n- 1 1/2 oz. / 45 ml. gin\n- .75 oz lime juice\n- 22.5 ml syrup';
	assert.deepEqual(draftFromText(text, notes, { fractions: true }).draft.ingredients, [
		'1½ oz. / 45 ml. gin',
		'¾ oz [[Cocktails/type/Lime Juice|lime juice]]',
		'22.5 ml syrup',
	]);
	assert.deepEqual(draftFromText(text, notes).draft.ingredients, [
		'1 1/2 oz. / 45 ml. gin',
		'.75 oz [[Cocktails/type/Lime Juice|lime juice]]',
		'22.5 ml syrup',
	]);
});

void test('a draft links a note’s exact name or alias, but not extra words, categories, or shared aliases', () => {
	const cabinet = [
		note('Angostura Bitters', 'bottle', { aliases: ['Ango'] }),
		note('Bitters', 'category'),
		note('Punt e Mes', 'bottle'),
		note('Crème de Cassis', 'type', { aliases: ['Cassis'] }),
		note('Cognac', 'type'),
		note('Gin', 'type', { aliases: ['Dry Gin'] }),
		note('London Dry Gin', 'type', { aliases: ['Dry Gin'] }),
	];
	const { draft, lines } = draftFromText(
		'Test\n\n## Ingredients\n- 2 dashes ango\n- 1 dash Bitters\n- 1 oz PUNT E MES\n- 1/2 oz creme de  cassis\n- 1 oz Cognac (Courvoisier VS)\n- 1 oz dry gin',
		cabinet,
	);
	assert.deepEqual(draft.ingredients, [
		'2 dashes [[Cocktails/bottle/Angostura Bitters|ango]]',
		'1 dash Bitters',
		'1 oz [[Cocktails/bottle/Punt e Mes|PUNT E MES]]',
		'1/2 oz [[Cocktails/type/Crème de Cassis|creme de  cassis]]',
		'1 oz Cognac (Courvoisier VS)',
		'1 oz dry gin',
	]);
	assert.deepEqual(
		lines.map((line) => line.linkedBy ?? null),
		['exact', null, 'exact', 'exact', null, null],
	);
	// Not linked, still suggested.
	assert.equal(lines[4]!.suggestions[0]?.name, 'Cognac');
});

void test('an exact-name link follows the Link text setting when given', () => {
	const cabinet = [note('Angostura Bitters', 'bottle', { aliases: ['Ango'] }), note('Punt e Mes', 'bottle')];
	const text = 'Test\n- 2 dashes ango\n- 1 oz PUNT E MES';
	assert.deepEqual(draftFromText(text, cabinet, { linkText: 'name' }).draft.ingredients, [
		'2 dashes [[Cocktails/bottle/Angostura Bitters|ango]]',
		'1 oz [[Cocktails/bottle/Punt e Mes|Punt e Mes]]',
	]);
	assert.deepEqual(draftFromText(text, cabinet, { linkText: 'alias' }).draft.ingredients, [
		'2 dashes [[Cocktails/bottle/Angostura Bitters|Angostura Bitters]]',
		'1 oz [[Cocktails/bottle/Punt e Mes|Punt e Mes]]',
	]);
});
