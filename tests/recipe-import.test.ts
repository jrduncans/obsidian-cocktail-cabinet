import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRecipeText, recipeIngredientNotes, suggestIngredient } from '../src/core/recipe-import';
import {
	fractionAmount,
	lineVolumeMl,
	recipeVolumeMl,
	splitIngredient,
	splitSavedLine,
} from '../src/core/recipe-amount';
import { renderNote } from '../src/core/notes';
import { wikiLink } from '../src/core/schema';
import type { CabinetNote } from '../src/core/schema';
import { duplicateRecipes, normalizeTag, parseTags, splitTags, tagChoices } from '../src/core/recipe-tags';
import { enhancedRecipeContent } from '../src/vault/recipe-document';

const OZ = 29.5735295625;

void test('Markdown review extracts source sections without inventing missing recipe details', () => {
	const result = parseRecipeText(
		'# A long recipe name\r\nSource: https://example.test/recipe\r\n\r\n## Ingredients\r\n- 1½ oz Gin\r\n- ¾ oz lime juice\r\n- Lime wheel, for garnish\r\n## Directions\r\n1. Shake.\r\n2. Strain.\r\n## Tasting Notes\r\nBright.',
	);
	assert.equal(result.name, 'A long recipe name');
	assert.equal(result.source, 'https://example.test/recipe');
	assert.deepEqual(result.ingredients, [
		{ amount: '1½ oz', text: 'Gin' },
		{ amount: '¾ oz', text: 'lime juice' },
		{ amount: '', text: 'Lime wheel, for garnish' },
	]);
	assert.equal(result.method, '1. Shake.\n2. Strain.');
	assert.equal(result.description, '');
	assert.equal(result.tastingNotes, 'Bright.');
	assert.deepEqual(result.warnings, []);
	assert.equal(parseRecipeText('## Ingredients\n- 1 oz Gin').method, '');
});

void test('plain ingredient lists, existing links, alternatives, and unsupported quantities survive rendering', () => {
	const result = parseRecipeText(
		'- 1–2 oz [[Gin]] or [[Vodka]]\n- a splash of soda\n- 1 oz (30 ml) lime juice\n- 2 dashes bitters',
	);
	const ingredients = result.ingredients.map((row) => [row.amount, row.text].filter(Boolean).join(' '));
	assert.deepEqual(ingredients, [
		'1–2 oz [[Gin]] or [[Vodka]]',
		'a splash of soda',
		'1 oz (30 ml) lime juice',
		'2 dashes bitters',
	]);
	const note = renderNote(
		'Cocktails',
		{ kind: 'recipe', name: 'Test', description: result.description, ingredients },
		'2026-10-31',
	);
	for (const ingredient of ingredients) assert.ok(note.content.includes(`- ${ingredient}`));
	assert.ok(result.warnings[0]?.includes('No Ingredients heading'));
	assert.equal(recipeVolumeMl(result.ingredients[0]!.amount), null);
	assert.equal(recipeVolumeMl(result.ingredients[2]!.amount), OZ);
	assert.equal(recipeVolumeMl(result.ingredients[2]!.amount, 'ml'), 30);
});

void test('unrecognized headings and indented continuations are retained for review', () => {
	const result = parseRecipeText(
		'# Test\n## Ingredients\n  - 30 ml Gin\n    optional brand notes\n### Garnish\n- Lime wheel\n## Glass\nCoupe\n## Method\nShake.\n## Notes\nFrom a notebook.',
	);
	assert.deepEqual(result.ingredients, [
		{ amount: '30 ml', text: 'Gin' },
		{ amount: '', text: 'Lime wheel' },
	]);
	assert.ok(result.description.includes('optional brand notes'));
	assert.ok(result.description.includes('### Garnish'));
	assert.ok(result.description.includes('## Glass\nCoupe'));
	assert.ok(result.description.includes('From a notebook.'));
	assert.equal(result.method, 'Shake.');
	assert.ok(result.warnings.length);
});

void test('metadata names and source are used without duplicating the title', () => {
	const result = parseRecipeText('# Source title\n## Ingredients\n1. 2 oz Gin', {
		'cc-name': 'Proper title',
		source: 'My notebook',
	});
	assert.equal(result.name, 'Proper title');
	assert.equal(result.source, 'My notebook');
	assert.equal(result.description, '');
	assert.deepEqual(result.ingredients, [{ amount: '2 oz', text: 'Gin' }]);
});

void test('bold section labels with colons are recognized', () => {
	const result = parseRecipeText('**Ingredients:**\n- 1 oz Gin\n**Instructions:**\nStir.');
	assert.deepEqual(result.ingredients, [{ amount: '1 oz', text: 'Gin' }]);
	assert.equal(result.method, 'Stir.');
});

void test('familiar amounts remain text while only single precise volumes are recognized', () => {
	for (const [amount, expected] of [
		['30 mL', 30],
		['3 cl', 30],
		['1 oz', 29.5735295625],
		['1½ fl. oz.', 44.36029434375],
		['1 1/2 ounces', 44.36029434375],
		['¾ oz', 22.180147171875],
		['.5 oz', 14.78676478125],
		['2,5 cl', 25],
	] as const)
		assert.ok(Math.abs(recipeVolumeMl(amount)! - expected) < 1e-9, amount);
	for (const amount of [
		'',
		'2 dashes',
		'1–2 barspoon',
		'1–2 oz',
		'about 30 ml',
		'1 oz (about 30 ml)',
		'1 part',
		'0 ml',
		'1/0 oz',
		'-1 oz',
		'2 oz + 1 oz',
	]) {
		assert.equal(recipeVolumeMl(amount), null, amount);
	}
	for (const line of [
		'1½ oz Gin',
		'1 1/2 ounces Gin',
		'2 dashes bitters',
		'1–2 oz Gin',
		'1 oz (30 ml) Gin',
		'a splash of Gin',
		'1 lime wheel',
	]) {
		const parsed = splitIngredient(line);
		assert.equal([parsed.amount, parsed.text].filter(Boolean).join(' '), line);
	}
});

const notes: CabinetNote[] = [
	{ path: 'Cocktails/Families/Gin.md', name: 'Gin', kind: 'family', parents: [] },
	{ path: 'Cocktails/Types/London Dry Gin.md', name: 'London Dry Gin', kind: 'type', parents: [] },
	{ path: 'Cocktails/Bottles/Named Gin.md', name: 'Named Gin', kind: 'bottle', parents: [] },
	{
		path: 'Cocktails/Types/Rhum Agricole Blanc.md',
		name: 'Unaged Rhum Agricole',
		aliases: ['Rhum Agricole Blanc'],
		kind: 'type',
		parents: [],
	},
	{ path: 'Cocktails/Ingredients/Lime.md', name: 'Fresh lime', kind: 'ingredient', parents: [] },
	{ path: 'Cocktails/Recipes/Gin.md', name: 'Gin', kind: 'recipe', parents: [] },
];

void test('suggestions rank exact identities and aliases without inferring a stocked bottle or a style default', () => {
	assert.equal(suggestIngredient('Gin', notes)[0]?.kind, 'family');
	assert.equal(suggestIngredient('rhum agricole blanc', notes)[0]?.name, 'Unaged Rhum Agricole');
	assert.equal(suggestIngredient('fresh lime', notes)[0]?.kind, 'ingredient');
	assert.deepEqual(
		suggestIngredient('Gin', [{ path: 'Types/Ginger Ale.md', name: 'Ginger Ale', kind: 'type', parents: [] }]),
		[],
	);
	assert.deepEqual(suggestIngredient('Gin or Vodka', notes), []);
	assert.deepEqual(suggestIngredient('[[Gin]]', notes), []);
	assert.deepEqual(suggestIngredient('Unknown ingredient', notes), []);
	assert.ok(recipeIngredientNotes(notes).every((note) => note.kind !== 'recipe'));
	assert.equal(notes[0]?.name, 'Gin');
});

// Wordings from unlinked lines in a real vault, against a slice of its cabinet.
const cabinet: CabinetNote[] = [
	...(
		[
			['Gin', 'family'],
			['Rum', 'family'],
			['Bitters', 'family'],
			['Juice', 'category'],
			['Liqueur', 'category'],
			['Syrup', 'category'],
			['Blanco Tequila', 'type'],
			['Aged Rhum Agricole', 'type'],
			['Unaged Rhum Agricole', 'type'],
			['Pineapple Rum', 'type'],
			['Bonded Rye', 'type'],
			['Rye Whiskey', 'type'],
			['White Blended Rum', 'type'],
			['Aged Overproof Jamaican Rum', 'type'],
			['Unaged Overproof Jamaican Rum', 'type'],
			['Lime Juice', 'type'],
			['Orange Juice', 'type'],
			['Pineapple Juice', 'type'],
			['Red Bitter Liqueur', 'type'],
			['Coffee Liqueur', 'type'],
			['Plymouth Gin', 'type'],
			['London Dry Gin', 'type'],
			['Fernet', 'type'],
			['Soda Water', 'type'],
			['Tonic Water', 'type'],
			['Cream of Coconut', 'type'],
			['Crème de Cacao', 'type'],
			['Plymouth Sloe Gin', 'bottle'],
			['Plymouth Gin Navy Strength', 'bottle'],
			["Broker's London Dry Gin", 'bottle'],
			['Appleton Estate Signature', 'bottle'],
			['Smith & Cross', 'bottle'],
			['Fernet Branca', 'bottle'],
			['Angostura Cocoa Bitters', 'bottle'],
			['Water', 'ingredient'],
			['Heavy Cream', 'ingredient'],
		] as const
	).map(([name, kind]): CabinetNote => ({ path: `Cocktails/${kind}/${name}.md`, name, kind, parents: [] })),
];
const top = (wording: string) => suggestIngredient(wording, cabinet)[0]?.name;
const names = (wording: string) => suggestIngredient(wording, cabinet).map((note) => note.name);

void test('words match in any order, inside parentheses too', () => {
	assert.equal(top('Tequila (Blanco)'), 'Blanco Tequila');
	assert.equal(top('aged agricole rhum'), 'Aged Rhum Agricole');
	assert.deepEqual(names('Rum (Rhum Agricole)').slice(0, 2), ['Aged Rhum Agricole', 'Unaged Rhum Agricole']);
	assert.equal(top('Rum (Pineapple-Flavored)'), 'Pineapple Rum');
	assert.equal(top('Rye (Bonded)'), 'Bonded Rye');
	assert.equal(top('White Rum'), 'White Blended Rum');
	assert.equal(top('Fernet-Branca'), 'Fernet Branca');
	assert.equal(top('Cocoa Bitters'), 'Angostura Cocoa Bitters');
	assert.equal(top('dark crème de cacao'), 'Crème de Cacao');
	assert.equal(top('cream of coconut, preferably Coco Lopez'), 'Cream of Coconut');
	// Whole words only.
	assert.ok(!names('ginger syrup').includes('Gin'));
});

void test('the most specific match ranks first, and a category is suggested only by its own name', () => {
	assert.equal(top('fresh lime juice'), 'Lime Juice');
	assert.equal(top('freshly squeezed blood orange juice'), 'Orange Juice');
	assert.equal(top('Italian red bitter liqueur'), 'Red Bitter Liqueur');
	assert.equal(top('Galliano Espresso coffee liqueur'), 'Coffee Liqueur');
	assert.deepEqual(names('Marion Blackberry Syrup'), []);
	assert.ok(!names('pineapple juice, preferably fresh').includes('Juice'));
	assert.equal(top('Syrup'), 'Syrup');
	assert.deepEqual(names('dry gin').slice(0, 2), ['London Dry Gin', 'Gin']);
});

void test('a preferred brand points to its bottle, and serving notes are ignored', () => {
	assert.deepEqual(names('gin, preferably Plymouth').slice(0, 2), ['Plymouth Gin', 'Gin']);
	assert.equal(top('Jamaica rum, preferably Appleton Signature'), 'Appleton Estate Signature');
	assert.equal(top('rum, preferably Smith and Cross'), 'Smith & Cross');
	assert.equal(top('gold rum (preferably Barbancourt 4 Star Rum)'), 'Rum');
	assert.equal(top('gin, such as Beefeater'), 'Gin');
	assert.equal(top('Soda water, to top'), 'Soda Water');
	assert.equal(top('tonic, to top (preferably Q)'), 'Tonic Water');
	assert.equal(top('pineapple juice, preferably from golden Hawaiian pineapples'), 'Pineapple Juice');
	assert.ok(!names('Coco Lopez coconut cream').includes('Heavy Cream'));
	// Alternatives still get no suggestions, but "and" inside a brand isn't one.
	assert.deepEqual(names('vodka or gin'), []);
	assert.deepEqual(names('gin / vodka'), []);
});

void test('an explicitly empty Ingredients section cannot borrow unrelated lists', () => {
	const result = parseRecipeText('# Test\n## Ingredients\n## Shopping\n- Buy a shaker');
	assert.deepEqual(result.ingredients, []);
	assert.ok(result.description.includes('Buy a shaker'));
});

void test('accepted links retain the recipe wording while identifying the actual cabinet note', () => {
	const note = suggestIngredient('rhum agricole blanc', notes)[0]!;
	const ingredient = `1 oz ${wikiLink(note.path, 'rhum agricole blanc')}`;
	const rendered = renderNote(
		'Cocktails',
		{ kind: 'recipe', name: 'Test', description: '', ingredients: [ingredient] },
		'2026-10-31',
	);
	assert.ok(rendered.content.includes('1 oz [[Cocktails/Types/Rhum Agricole Blanc|rhum agricole blanc]]'));
});

const COPIED_RECIPE = `2 oz Gin (Cold River)
1 oz Sweet Vermouth (Cocchi Vermouth di Torino)
1/2 oz Strega
1/4 oz Fernet Branca
1 barspoon (1/8 oz) Benedictine
2 dash Regan's Orange Bitters
2 dash Peychaud's Bitters

Stir with ice and strain into a cocktail glass. Garnish with a grapefruit twist.`;

void test('copied website text needs no Markdown headings or bullets', () => {
	const recipe = parseRecipeText(COPIED_RECIPE);
	assert.equal(recipe.name, '');
	assert.equal(recipe.ingredients.length, 7);
	assert.deepEqual(recipe.ingredients[0], { amount: '2 oz', text: 'Gin (Cold River)' });
	assert.deepEqual(recipe.ingredients[1], { amount: '1 oz', text: 'Sweet Vermouth (Cocchi Vermouth di Torino)' });
	assert.deepEqual(recipe.ingredients[4], { amount: '1 barspoon (1/8 oz)', text: 'Benedictine' });
	assert.deepEqual(recipe.ingredients[5], { amount: '2 dash', text: "Regan's Orange Bitters" });
	assert.equal(recipe.method, 'Stir with ice and strain into a cocktail glass. Garnish with a grapefruit twist.');
	assert.equal(recipe.description, '');
	assert.equal(recipe.source, '');
	const lines = recipe.ingredients.map((row) => `${row.amount} ${row.text}`);
	assert.equal(lines.join('\n'), COPIED_RECIPE.split('\n\n')[0]);
});

void test('plain copied text accepts CRLF, hard breaks, list markers, and a numbered method', () => {
	const recipe = parseRecipeText(COPIED_RECIPE.replaceAll('\n', '\\\r\n').replace('Stir with', '1. Stir with'));
	assert.equal(recipe.ingredients.length, 7);
	assert.ok(recipe.method.startsWith('1. Stir with'));
	assert.equal(recipe.ingredients[0]?.text, 'Gin (Cold River)');
	const bulleted = parseRecipeText('- 2 oz Gin\n- 1 oz Sweet Vermouth\n\nStir with ice.\nStrain.');
	assert.equal(bulleted.ingredients.length, 2);
	assert.equal(bulleted.method, 'Stir with ice.\nStrain.');
});

void test('unknown prose and embedded code remain content for review', () => {
	const recipe = parseRecipeText(
		'From a clipping.\n```text\n2 oz This is a code example\n```\n2 oz Gin\n\nThis is an unusual preparation without a recognized verb.',
	);
	assert.deepEqual(recipe.ingredients, [{ amount: '2 oz', text: 'Gin' }]);
	assert.ok(recipe.description.includes('From a clipping.'));
	assert.ok(recipe.description.includes('```text\n2 oz This is a code example\n```'));
	assert.ok(recipe.description.includes('unusual preparation'));
});

void test('bare barspoons and teaspoons count as one US teaspoon; explicit volumes win', () => {
	assert.equal(recipeVolumeMl('1 barspoon'), 4.92892159375);
	assert.equal(recipeVolumeMl('2 barspoons'), 2 * 4.92892159375);
	assert.equal(recipeVolumeMl('1/2 tsp'), 4.92892159375 / 2);
	assert.equal(recipeVolumeMl('1 teaspoon'), 4.92892159375);
	assert.equal(recipeVolumeMl('1 tablespoon'), 3 * 4.92892159375);
	assert.equal(recipeVolumeMl('1/2 tbsp'), 1.5 * 4.92892159375);
	assert.equal(recipeVolumeMl('1 tbsp (15 ml)'), 15);
	assert.equal(recipeVolumeMl('1 barspoon (1/8 oz)'), 29.5735295625 / 8);
	assert.equal(recipeVolumeMl('1 barspoon (5 ml)'), 5);
	assert.equal(recipeVolumeMl('1/0 barspoon (5 ml)'), null);
	assert.equal(recipeVolumeMl('1 barspoon (about 5 ml)'), null);
	assert.equal(recipeVolumeMl('1/8 teaspoon (8 drops)'), 4.92892159375 / 8);
	assert.equal(recipeVolumeMl('⅛ tsp (2 dashes)'), 4.92892159375 / 8);
	assert.equal(recipeVolumeMl('1/2 oz (8 drops)'), 29.5735295625 / 2);
});

void test('parenthetical brands are offered before a generic identity without changing source wording', () => {
	const brandNotes: CabinetNote[] = [
		...notes,
		{ path: 'Cocktails/Bottles/Cold River Gin.md', name: 'Cold River Gin', kind: 'bottle', parents: [] },
		{ path: 'Cocktails/Types/Sweet Vermouth.md', name: 'Sweet Vermouth', kind: 'type', parents: [] },
		{ path: 'Cocktails/Bottles/Cocchi.md', name: 'Cocchi Vermouth di Torino', kind: 'bottle', parents: [] },
	];
	const recipe = parseRecipeText(COPIED_RECIPE);
	assert.equal(suggestIngredient(recipe.ingredients[0]!.text, brandNotes)[0]?.name, 'Cold River Gin');
	assert.ok(suggestIngredient(recipe.ingredients[0]!.text, brandNotes).some((note) => note.name === 'Gin'));
	assert.equal(suggestIngredient(recipe.ingredients[1]!.text, brandNotes)[0]?.name, 'Cocchi Vermouth di Torino');
	assert.equal(recipe.ingredients[0]!.text, 'Gin (Cold River)');
});

void test('a method without a heading stays in order before explicitly headed steps', () => {
	const result = parseRecipeText('## Ingredients\n- 2 oz Gin\n\nStir with ice.\n## Method\nStrain.');
	assert.equal(result.ingredients.length, 1);
	assert.equal(result.method, 'Stir with ice.\nStrain.');
});

void test('parenthetical ounce and mL equivalents use the preferred unit, ounces by default, preserving source text', () => {
	for (const [amount, ml, oz] of [
		['2 oz (60 ml)', 60, 2],
		['2oz (60ml)', 60, 2],
		['¼ oz (7.5 ml)', 7.5, 0.25],
		['60 ml (2 oz)', 60, 2],
		['1 1/2 ounces (45 milliliters)', 45, 1.5],
		['1½ fl. oz. (45 mL)', 45, 1.5],
		['¼ oz (7,5 ml)', 7.5, 0.25],
	] as const) {
		assert.equal(recipeVolumeMl(amount, 'ml'), ml, amount);
		assert.ok(Math.abs(recipeVolumeMl(amount)! - oz * OZ) < 1e-9, amount);
		assert.equal(recipeVolumeMl(amount, 'oz'), recipeVolumeMl(amount), amount);
		assert.deepEqual(splitIngredient(`${amount} Bourbon`), { amount, text: 'Bourbon' });
	}
	for (const amount of [
		'1–2 oz (30 ml)',
		'2 oz (30–60 ml)',
		'1 oz (about 30 ml)',
		'1/0 oz (30 ml)',
		'0 oz (30 ml)',
		'1 oz (0 ml)',
		'1 oz (30 ml + 5 ml)',
		'1 oz (2 oz)',
		'30 ml (45 ml)',
	]) {
		assert.equal(recipeVolumeMl(amount), null, amount);
		assert.equal(recipeVolumeMl(amount, 'ml'), null, amount);
	}
	// Pairs without US fluid ounces keep the stated mL, whichever unit is preferred.
	assert.equal(recipeVolumeMl('1 tbsp (15 ml)'), 15);
	assert.equal(recipeVolumeMl('3 cl (30 ml)'), 30);
});

void test('a line gives the same volume however it writes both units: parenthetical, slash, or middle dot', () => {
	const forms = [
		'1 oz (30 ml) Campari',
		'30 ml (1 oz) Campari',
		'1 oz. / 30 ml. Campari',
		'1 oz / 30 ml Campari',
		'30 ml / 1 oz Campari',
		'1 oz · 30 ml Campari',
		'30 ml · 1 oz Campari',
	];
	for (const line of forms) {
		assert.equal(lineVolumeMl(line), OZ, line);
		assert.equal(lineVolumeMl(line, 'oz'), OZ, line);
		assert.equal(lineVolumeMl(line, 'ml'), 30, line);
	}
	// One unit alone, or an echo that isn't oz against mL, reads the amount as before.
	assert.equal(lineVolumeMl('1 oz Campari', 'ml'), OZ);
	assert.equal(lineVolumeMl('30 ml Campari'), 30);
	assert.equal(lineVolumeMl('1 oz / 3 cl Campari', 'ml'), OZ);
	assert.equal(lineVolumeMl('1 oz (30 ml) / 30 ml Campari', 'oz'), OZ);
	assert.equal(lineVolumeMl('2 dashes Angostura'), null);
	assert.equal(lineVolumeMl('Campari'), null);
});

void test('inline tags split off the end of tasting notes, and the tags property reads either shape', () => {
	assert.deepEqual(splitTags('Bright and dry.\n\n#shaken #tiki\n'), {
		text: 'Bright and dry.',
		tags: ['shaken', 'tiki'],
	});
	assert.deepEqual(splitTags('#stirred'), { text: '', tags: ['stirred'] });
	assert.deepEqual(splitTags('Good with #mezcal in it.'), { text: 'Good with #mezcal in it.', tags: [] });
	assert.deepEqual(splitTags('Notes\n#shaken\n#Tiki #tiki'), { text: 'Notes', tags: ['shaken', 'Tiki'] });
	assert.deepEqual(splitTags('# Heading'), { text: '# Heading', tags: [] });
	assert.deepEqual(parseTags(['#tiki', 'Tiki', 'cocktail/sour', 'bad tag', 3]), ['tiki', 'cocktail/sour']);
	assert.deepEqual(parseTags('tiki, highball #bubbles'), ['tiki', 'highball', 'bubbles']);
	assert.deepEqual(parseTags(null), []);
	assert.equal(normalizeTag('#lower-abv'), 'lower-abv');
	assert.equal(normalizeTag('two words'), null);
	assert.equal(normalizeTag('1984'), null);
});
void test('tag choices are only tags already used, most used first, then the recipe’s own', () => {
	const counts = new Map([
		['tiki', 85],
		['Shaken', 200],
		['onegulpchallenge', 1],
	]);
	assert.deepEqual(tagChoices(['custom', 'shaken'], counts), ['Shaken', 'tiki', 'onegulpchallenge', 'custom']);
	assert.deepEqual(tagChoices([], new Map()), []);
});
void test('duplicate recipes match loosely on name, filename, and aliases', () => {
	const recipe = (name: string, file = name, aliases: string[] = []): CabinetNote => ({
		name,
		path: `Cocktails/Recipes/${file}.md`,
		kind: 'recipe',
		parents: [],
		aliases,
	});
	const notes = [
		recipe('Vieux Carré', 'Vieux Carre'),
		recipe('Army & Navy'),
		recipe('Last Word', 'Last Word', ['The Final Word']),
		{ name: 'Daiquiri', path: 'Cocktails/Types/Daiquiri.md', kind: 'type', parents: [] } as CabinetNote,
	];
	const names = (name: string, except?: string) => duplicateRecipes(name, notes, except).map((note) => note.name);
	assert.deepEqual(names('vieux carre'), ['Vieux Carré']);
	assert.deepEqual(names('Army and Navy'), ['Army & Navy']);
	assert.deepEqual(names('Final Word'), ['Last Word']);
	assert.deepEqual(names('The Last Word'), ['Last Word']);
	assert.deepEqual(names('Daiquiri'), []);
	assert.deepEqual(names('Vieux Carré', 'Cocktails/Recipes/Vieux Carre.md'), []);
	assert.deepEqual(names('  '), []);
});
void test('enhancing takes the reviewed rating, and keeps an unreadable one when none is given', () => {
	const original = '---\nrating: "great"\n---\nText';
	const draft = {
		kind: 'recipe' as const,
		name: 'Test',
		ingredients: ['1 oz Gin'],
		method: '',
		description: '',
		tastingNotes: '',
	};
	assert.match(enhancedRecipeContent(original, { ...draft, properties: { rating: 4 } }), /"rating":4/);
	assert.match(enhancedRecipeContent(original, { ...draft, properties: {} }), /"rating":"great"/);
});
void test('enhancing replaces saved tags with the reviewed ones, and none removes the property', () => {
	const original = '---\ntags: [old]\n---\nText';
	const draft = { kind: 'recipe' as const, name: 'Test', ingredients: ['1 oz Gin'], method: '', description: '' };
	assert.match(enhancedRecipeContent(original, { ...draft, properties: { tags: ['tiki'] } }), /"tags":\["tiki"\]/);
	assert.doesNotMatch(enhancedRecipeContent(original, { ...draft, properties: { tags: null } }), /tags/);
	assert.doesNotMatch(enhancedRecipeContent(original, draft), /Tasting Notes/);
	assert.match(enhancedRecipeContent(original, { ...draft, tastingNotes: 'Kept.' }), /### Tasting Notes\n\nKept\./);
});

void test('a short first line without a heading becomes the recipe name', () => {
	const named = parseRecipeText('Adonis\n\n- 1 oz sweet vermouth\n- 2 oz amontillado sherry\n\nStir with ice.');
	assert.equal(named.name, 'Adonis');
	assert.equal(named.description, '');
	assert.equal(named.ingredients.length, 2);
	assert.equal(parseRecipeText('**Last Word**\n3/4 oz gin\n3/4 oz lime').name, 'Last Word');
	for (const first of [
		'A bright, bitter aperitif.',
		'2 oz gin',
		'- 1 oz rye',
		'Source: Death & Co',
		'Stir with ice',
		'https://example.test/recipe',
		'Ingredients',
	])
		assert.equal(parseRecipeText(`${first}\n\n- 1 oz rye\n- 1 oz sweet vermouth`).name, '', first);
	assert.equal(parseRecipeText('# Proper Title\n\n- 1 oz rye').name, 'Proper Title');
});

void test('a saved line keeps an echoed volume with the amount, so the wording is just the link', () => {
	assert.deepEqual(splitSavedLine('1½ oz · 45 ml [[Cocktails/Types/Aged Rhum Agricole|aged rhum agricole]]'), {
		amount: '1½ oz · 45 ml',
		text: '[[Cocktails/Types/Aged Rhum Agricole|aged rhum agricole]]',
	});
	assert.deepEqual(splitSavedLine('1 oz. / 30 ml. [[Cocktails/Types/London Dry Gin|London Dry Gin]]'), {
		amount: '1 oz. / 30 ml.',
		text: '[[Cocktails/Types/London Dry Gin|London Dry Gin]]',
	});
	assert.deepEqual(splitSavedLine('1 dash [[Cocktails/Types/Orange Bitters|orange bitters]]'), {
		amount: '1 dash',
		text: '[[Cocktails/Types/Orange Bitters|orange bitters]]',
	});
	assert.deepEqual(splitSavedLine('Garnish: lime wheel'), { amount: '', text: 'Garnish: lime wheel' });
});

void test('fluid-ounce amounts are written with fraction characters', () => {
	const cases: [string, string][] = [
		['1 1/2 oz', '1½ oz'],
		['1 ½ oz', '1½ oz'],
		['1.5 oz', '1½ oz'],
		['.75 oz', '¾ oz'],
		['0.25 oz', '¼ oz'],
		['3/4 oz', '¾ oz'],
		['2⁄3 oz', '⅔ oz'],
		['1 1/3 ounces', '1⅓ ounces'],
		['1/2 ounce', '½ ounce'],
		['1.125 oz.', '1⅛ oz.'],
		['2/4 fl oz', '½ fl oz'],
		['1.5oz', '1½ oz'],
		['2.0 oz', '2 oz'],
		['1 1/2 oz (45 ml)', '1½ oz (45 ml)'],
		['1.5 oz · 45 ml', '1½ oz · 45 ml'],
		['1 oz. / 30 ml.', '1 oz. / 30 ml.'],
	];
	for (const [given, written] of cases) assert.equal(fractionAmount(given), written, given);
});

void test('amounts without an exact fraction character, ranges, and other units are left alone', () => {
	for (const amount of [
		'1½ oz',
		'2 oz',
		'1.3 oz',
		'3/8 oz',
		'.33 oz',
		'1-1.5 oz',
		'1 to 1 1/2 oz',
		'1.5 oz - 2 oz',
		'22.5 ml',
		'1/2 barspoon',
		'1.5 cl',
		'45 ml (1 1/2 oz)',
		'2 dashes',
		'',
	])
		assert.equal(fractionAmount(amount), amount, amount);
});

void test('a bare Garnish: label gives one Garnish line per item below it (Liber & Co)', () => {
	const result = parseRecipeText(
		'## Ingredients\n- ¾ oz Marion Blackberry Syrup\n- 1 ½ oz gin\n- Garnish:\n- blackberries\n- lemon wheel\n## Method\nShake.',
	);
	assert.deepEqual(result.ingredients, [
		{ amount: '¾ oz', text: 'Marion Blackberry Syrup' },
		{ amount: '1 ½ oz', text: 'gin' },
		{ amount: '', text: 'Garnish: blackberries' },
		{ amount: '', text: 'Garnish: lemon wheel' },
	]);
	// Bold labels and a trailing label with nothing below it.
	assert.deepEqual(parseRecipeText('## Ingredients\n- 1 oz gin\n- **Garnish:**\n- lemon twist').ingredients.at(-1), {
		amount: '',
		text: 'Garnish: lemon twist',
	});
	assert.deepEqual(parseRecipeText('## Ingredients\n- 1 oz gin\n- Garnish:').ingredients, [
		{ amount: '1 oz', text: 'gin' },
	]);
});

void test('glass and tools lines move from Ingredients to the top of Method', () => {
	const result = parseRecipeText(
		'## Ingredients\n- ¾ oz Lemon Lavender Cordial\n- 1 oz gin\n- Glass:\n- champagne flute\n- Garnish:\n- lemon twist\n## Method\nShake and strain.',
	);
	assert.deepEqual(result.ingredients, [
		{ amount: '¾ oz', text: 'Lemon Lavender Cordial' },
		{ amount: '1 oz', text: 'gin' },
		{ amount: '', text: 'Garnish: lemon twist' },
	]);
	assert.equal(result.method, 'Glass: champagne flute\n\nShake and strain.');
	const named = parseRecipeText(
		'## Ingredients\n- .75oz gin\n- Pearl Diver Glass\n- Cocktail Coupe\n- Tools: shaker, strainer\n- Glass: rocks\n## Method\nShake.',
	);
	assert.deepEqual(named.ingredients, [{ amount: '.75oz', text: 'gin' }]);
	assert.equal(named.method, 'Pearl Diver Glass\nCocktail Coupe\nTools: shaker, strainer\nGlass: rocks\n\nShake.');
	// A measured line naming glassware is still an ingredient.
	assert.equal(parseRecipeText('## Ingredients\n- 1 glass of wine').ingredients.length, 1);
});

void test('alcohol-content lines move from Ingredients to Description', () => {
	const result = parseRecipeText(
		'## Ingredients\n- 1 oz gin\n- 2/3 oz amaro\n- Alcohol content:\n- 1.6 standard drinks\n- 22.96% alc./vol. (45.92° proof)\n- 23 grams of pure alcohol\n## Method\nStir.',
	);
	assert.deepEqual(result.ingredients, [
		{ amount: '1 oz', text: 'gin' },
		{ amount: '2/3 oz', text: 'amaro' },
	]);
	assert.equal(
		result.description,
		'Alcohol content: 1.6 standard drinks, 22.96% alc./vol. (45.92° proof), 23 grams of pure alcohol.',
	);
});

void test('hashtag text stays in its ingredient line (Wix hashtag links)', () => {
	const linked = parseRecipeText(
		"## Ingredients\n- .5oz Don's Spices [#2](https://www.shakerofspirits.com/shaker-of-spirits/hashtags/2)\n- .5oz lime",
	);
	assert.deepEqual(linked.ingredients[0], { amount: '.5oz', text: "Don's Spices #2" });
	// Two links in a row both lose their address; one right after a "[" is bracketed text and is kept.
	const lines = parseRecipeText(
		'## Ingredients\n- 1 oz [Rum](https://e.test/a)[Fire](https://e.test/b)\n- 1 oz [[Gin](https://e.test/c)]',
	).ingredients.map((line) => line.text);
	assert.deepEqual(lines, ['RumFire', '[[Gin](https://e.test/c)]']);
	for (const split of [
		"## Ingredients\n- .25oz Don's Spices\n- #2\n- .5oz lime",
		"## Ingredients\n- .25oz Don's Spices\n#2\n- .5oz lime",
	]) {
		const result = parseRecipeText(split);
		assert.deepEqual(result.ingredients, [
			{ amount: '.25oz', text: "Don's Spices #2" },
			{ amount: '.5oz', text: 'lime' },
		]);
		assert.equal(result.description, '');
	}
});

void test('an inline garnish line keeps its wording, and a bare label without a bullet still labels the lines below', () => {
	assert.deepEqual(parseRecipeText('## Ingredients\n- 1 oz gin\n- **Garnish:** lemon twist').ingredients.at(-1), {
		amount: '',
		text: '**Garnish:** lemon twist',
	});
	assert.deepEqual(
		parseRecipeText('## Ingredients\n- 1 oz gin\nGarnish:\n- lime wheel\n## Method\nShake.').ingredients,
		[
			{ amount: '1 oz', text: 'gin' },
			{ amount: '', text: 'Garnish: lime wheel' },
		],
	);
});

void test('a recipe card copied as plain text keeps every ingredient', () => {
	const result = parseRecipeText(
		'Fall Drink\nPRINT ME\n¾ oz/22.5 ml rye\n2 dashes tincture*\n1 large strip orange peel\nCombine all ingredients.\nStir.\n*To make tincture, soak 4 ounces cinnamon.\n\nRecipe printed courtesy of example.test',
	);
	assert.equal(result.name, 'Fall Drink');
	assert.deepEqual(result.ingredients, [
		{ amount: '¾ oz/22.5 ml', text: 'rye' },
		{ amount: '2 dashes', text: 'tincture*' },
		{ amount: '', text: '1 large strip orange peel' },
	]);
	assert.equal(result.method, 'Combine all ingredients.\nStir.');
	assert.equal(result.description, '*To make tincture, soak 4 ounces cinnamon.');
});

void test('a pasted heading above measured lines names the recipe; other headed lists stay in Description', () => {
	const card = parseRecipeText(
		'### Fall Drink\n- 1 oz gin\n- 1 oz lime\n\nShake.\n\n### Tincture\n- 1 oz rum\n- 2 oz tea',
	);
	assert.equal(card.name, 'Fall Drink');
	assert.equal(card.ingredients.length, 2);
	assert.equal(card.method, 'Shake.');
	assert.match(card.description, /### Tincture\n- 1 oz rum/);
	assert.equal(parseRecipeText('# Test\n## Shopping\n- Buy a shaker\n- 1 oz gin').ingredients.length, 0);
});

void test('a volume echoed against the unit is part of the amount and pours once', () => {
	assert.equal(recipeVolumeMl('¾ oz/22.5 ml', 'ml'), 22.5);
	assert.ok(Math.abs(recipeVolumeMl('¾ oz/22.5 ml')! - 22.18) < 0.01);
	assert.equal(recipeVolumeMl('30 ml/1 oz', 'ml'), 30);
	assert.ok(Math.abs(recipeVolumeMl('1/2 oz')! - 14.79) < 0.01);
});

void test('a mixed number run together reads as whole and fraction, never as an improper fraction', () => {
	const ounces = (amount: string) => Number((recipeVolumeMl(amount)! / 29.5735295625).toFixed(4));
	assert.equal(ounces('13⁄4 oz'), 1.75);
	assert.equal(ounces('11/2 oz/45 ml'), 1.5);
	assert.equal(ounces('21/4 oz'), 2.25);
	assert.equal(ounces('12/3 oz'), 1.6667);
	// Already proper, already spaced, or not a whole number and a proper fraction.
	assert.equal(ounces('11/16 oz'), 0.6875);
	assert.equal(ounces('1 3/4 oz'), 1.75);
	assert.equal(ounces('3/4 oz'), 0.75);
	assert.equal(ounces('3/2 oz'), 1.5);
	assert.equal(ounces('10/4 oz'), 2.5);
	assert.equal(fractionAmount('13⁄4 oz/50 ml'), '1¾ oz/50 ml');
	assert.equal(fractionAmount('1 3/4 oz'), '1¾ oz');
});
