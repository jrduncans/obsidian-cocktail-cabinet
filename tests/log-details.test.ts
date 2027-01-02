import assert from 'node:assert/strict';
import test from 'node:test';
import { calledFor, pouredLines, startingAmount, takesAmount, typedAmount, withAmount } from '../src/core/log-details';
import { readLine } from '../src/core/line-reading';
import { appendDailyEntry, dailyLogLine, dailyLogText, hasDailyLog } from '../src/core/logging-daily';
import { classifyLoggingLines, SKIP_LINE, withTopUps } from '../src/core/logging-lines';
import { partAmount, planLogging } from '../src/core/logging-plan';
import type { LineSelection } from '../src/core/logging-plan';
import { removeDailyEntry } from '../src/core/log-undo';
import { amountUnit, scaledAmount } from '../src/core/scaled-amount';
import { PROP } from '../src/core/schema';
import type { CabinetNote, NoteKind } from '../src/core/schema';

const note = (kind: NoteKind, name: string, ...parents: CabinetNote[]): CabinetNote => ({
	path: `Cocktails/${kind}/${name}.md`,
	name,
	kind,
	parents: parents.map((parent) => parent.path),
});
const gin = note('type', 'Gin');
const rye = note('type', 'Rye');
const bitters = note('type', 'Aromatic Bitters');
const lime = note('type', 'Lime Juice');
const beefeater = note('bottle', 'Beefeater', gin);
const plymouth = note('bottle', 'Plymouth', gin);
const overholt = note('bottle', 'Old Overholt', rye);
const angostura = note('bottle', 'Angostura', bitters);
const negroni = note('recipe', 'Negroni');
const notes = [gin, rye, bitters, lime, beefeater, plymouth, overholt, angostura, negroni];
const sources = [beefeater, plymouth, overholt, angostura].map((bottle) => ({
	note: bottle,
	fields: { [PROP.kind]: 'bottle', [PROP.stockTracking]: 'volume', [PROP.volume]: 750, [PROP.open]: 500 },
}));
const resolve = (link: string) =>
	notes.find((item) => [item.name, item.path.replace(/\.md$/, '')].includes(link.split('|')[0]!))?.path ?? null;

function poured(
	lines: string[],
	choices: Record<number, LineSelection> = {},
	typed: Record<number, string> = {},
	exact = true,
	keepCalled = false,
) {
	const content = `### Ingredients\n${lines.map((line) => `- ${line}`).join('\n')}\n`;
	const read = classifyLoggingLines(content, notes, sources, resolve);
	const at = <T>(values: Record<number, T>) =>
		new Map(Object.entries(values).map(([index, value]) => [Number(index) + 1, value]));
	const amounts = at(typed);
	return pouredLines({
		content,
		lines: withTopUps(read, amounts),
		sources,
		selections: at(choices),
		amounts,
		unit: 'oz',
		exact,
		keepCalled,
	});
}

void test('a line’s amount field starts at the recipe’s amount, only in your unit', () => {
	const oz = 29.5735295625;
	assert.equal(startingAmount({ text: '2 oz [[Gin]]', ml: 2 * oz }, 'oz'), '2 oz');
	assert.equal(startingAmount({ text: '3/4 oz [[Gin]]', ml: 0.75 * oz }, 'oz'), '3/4 oz');
	assert.equal(startingAmount({ text: '1 1/2 oz (45 ml) gin', ml: 1.5 * oz }, 'oz'), '1 1/2 oz');
	assert.equal(startingAmount({ text: '1 1/2 oz (45 ml) gin', ml: 45 }, 'ml'), '45 ml');
	assert.equal(startingAmount({ text: '1 oz. / 30 ml. gin' }, 'oz'), '1 oz');
	assert.equal(startingAmount({ text: '1 oz · 30 ml gin' }, 'ml'), '30 ml');
	assert.equal(startingAmount({ text: '¾ oz/22.5 ml gin' }, 'oz'), '¾ oz');
	// Given in one unit, it stays there: what's shown is what's subtracted.
	assert.equal(startingAmount({ text: '45 ml [[Gin]]', ml: 45 }, 'oz'), '45 ml');
	assert.equal(startingAmount({ text: '2 cl [[Gin]]', ml: 20 }, 'oz'), '2 cl');
	assert.equal(startingAmount({ text: '3/4 oz [[Gin]]', ml: 0.75 * oz }, 'ml'), '3/4 oz');
	assert.equal(startingAmount({ text: '1 tsp (5 ml) syrup', ml: 5 }, 'oz'), '5 ml');
	assert.equal(startingAmount({ text: '2 dashes [[Aromatic Bitters]]' }, 'ml'), '2 dashes');
	const range = { text: '1–2 oz (30–60 ml) [[Gin]]', ml: 44.4, range: { lowMl: 29.6, highMl: 59.1 } };
	assert.equal(startingAmount(range, 'oz'), '1½ oz');
	assert.equal(startingAmount(range, 'ml'), '45 ml');
});

void test('a typed amount is kept per serving, and only when it pours differently', () => {
	const line = { text: '2 oz [[Gin]]', ml: 59.147059125 };
	assert.equal(typedAmount(line, ' ', 1, 'oz'), null);
	assert.equal(typedAmount(line, '2.0 oz', 1, 'oz'), null);
	assert.equal(typedAmount(line, '2.25 oz', 1, 'oz'), '2¼ oz');
	assert.equal(typedAmount(line, '2.25 oz', 1, 'oz', false), '2.25 oz');
	assert.equal(typedAmount(line, '50 ml', 1, 'oz'), '50 ml');
	// A number alone keeps the unit it replaces.
	assert.equal(typedAmount(line, '2.25', 1, 'oz'), '2¼ oz');
	assert.equal(typedAmount({ text: '1 oz (30 ml) gin' }, '3/4', 1, 'oz'), '¾ oz');
	assert.equal(typedAmount({ text: '1 oz (30 ml) gin' }, '25', 1, 'ml'), '25 ml');
	assert.equal(typedAmount({ text: '1 dash [[Aromatic Bitters]]' }, '3', 1, 'oz'), '3 dashes');
	// The field is for every serving.
	assert.equal(typedAmount(line, '4 oz', 2, 'oz'), null);
	assert.equal(typedAmount(line, '4.5', 2, 'oz'), '2¼ oz');
	assert.equal(typedAmount({ text: '2 dashes [[Aromatic Bitters]]' }, '4', 2, 'oz'), null);
	assert.equal(scaledAmount(typedAmount(line, '100 ml', 3, 'oz')!, 3), '100 ml');
});

void test('a number alone is in the unit shown', () => {
	assert.equal(partAmount('1', 'oz')!.ml, 29.5735295625);
	assert.equal(partAmount('1½', 'oz')!.ml, 44.36029434375);
	assert.equal(partAmount('45', 'ml')!.ml, 45);
	assert.equal(partAmount('1-2', 'oz'), null);
	assert.equal(amountUnit('2 cl', 'oz'), 'ml');
	assert.equal(amountUnit('1½ oz', 'ml'), 'oz');
	assert.equal(amountUnit('1 barspoon', 'ml'), 'ml');
});

void test('detailed entries give two-unit amounts only in your unit, rounded', () => {
	assert.deepEqual(poured(['1 oz (30 ml) [[Gin]]', '45 ml [[Rye]]', '1 oz [[Gin]]'], {}, { 2: '33.333333333 ml' }), [
		'1 oz [[Gin]]',
		'45 ml [[Rye]]',
		'33.33 ml [[Gin]]',
	]);
	assert.deepEqual(poured(['1 oz (30 ml) [[Gin]]'], {}, {}, false), ['1 oz (30 ml) [[Gin]]']);
});

void test('a changed amount replaces the recipe’s, with any restated volume', () => {
	assert.equal(withAmount('1 oz. / 30 ml. [[Gin]], chilled', '1¼ oz'), '1¼ oz [[Gin]], chilled');
	assert.equal(withAmount('Orange peel', '1 oz'), 'Orange peel');
});

void test('a top’s amount goes where a recipe would say it, and reads back as that pour', () => {
	const given: [string, string][] = [
		['Top with [[Prosecco]]', 'Top with 3 oz [[Prosecco]]'],
		['Top with chilled [[Prosecco]], gently', 'Top with 3 oz chilled [[Prosecco]], gently'],
		['Top up with soda', 'Top up with 3 oz soda'],
		['Fill the glass with [[Soda]]', 'Fill the glass with 3 oz [[Soda]]'],
		['Top: [[Soda]]', 'Top: 3 oz [[Soda]]'],
		['Top [[Soda]]', 'Top 3 oz [[Soda]]'],
		['[[Prosecco]], to top', '3 oz [[Prosecco]], to top'],
		['[[Soda|Top with soda]]', '3 oz [[Soda|Top with soda]]'],
		['Top with a splash of [[Soda]]', 'Top with 3 oz [[Soda]]'],
		['Top with cream of coconut', 'Top with 3 oz cream of coconut'],
		// One that gives an amount has it replaced, as a split's parts need.
		['Top with 2 oz (60 ml) [[Soda]]', 'Top with 3 oz [[Soda]]'],
		['[[Soda]], top with 2 oz', '[[Soda]], top with 3 oz'],
	];
	for (const [line, expected] of given) {
		assert.equal(withAmount(line, '3 oz'), expected);
		assert.equal(readLine(expected).ml, 3 * 29.5735295625);
	}
	assert.equal(withAmount('Top with [[Prosecco]]', ''), 'Top with [[Prosecco]]');
	for (const amount of [
		'.5 oz',
		'2⁄3 oz',
		'1 ½ oz',
		'3 fl oz',
		'2 tbsp',
		'1 barspoon',
		'90 millilitres',
		'1 heaping oz',
	])
		assert.equal(readLine(withAmount('Top with [[Prosecco]]', amount)).ml, partAmount(amount)!.ml, amount);
});

void test('a top’s field starts blank, and a number alone is in your unit', () => {
	const line = { text: 'Top with [[Gin]]' };
	assert.equal(takesAmount(line.text), true);
	assert.equal(takesAmount('Splash of [[Gin]]'), false);
	assert.equal(startingAmount(line, 'oz'), '');
	assert.equal(typedAmount(line, '', 1, 'oz'), null);
	assert.equal(typedAmount(line, '3', 1, 'oz'), '3 oz');
	assert.equal(typedAmount(line, '90', 1, 'ml'), '90 ml');
	assert.equal(typedAmount(line, '3', 2, 'oz'), '1½ oz');
	assert.equal(typedAmount(line, '90 ml', 1, 'oz'), '90 ml');
});

void test('a top with an amount names its bottle, splits, and keeps its wording', () => {
	const top = ['Top with [[Gin]]'];
	const split = {
		0: [
			{ path: beefeater.path, amount: '2 oz' },
			{ path: plymouth.path, amount: '1 oz' },
		],
	};
	assert.deepEqual(poured(top, { 0: beefeater.path }, { 0: '3 oz' }), [
		'Top with 3 oz [[Cocktails/bottle/Beefeater|Beefeater]]',
	]);
	assert.deepEqual(poured(['Top with [[Gin]] or [[Rye]]'], { 0: overholt.path }, { 0: '3 oz' }), [
		'Top with 3 oz [[Cocktails/bottle/Old Overholt|Old Overholt]]',
	]);
	assert.deepEqual(poured(top, split, { 0: '3 oz' }), [
		'Top with 2 oz [[Cocktails/bottle/Beefeater|Beefeater]]',
		'Top with 1 oz [[Cocktails/bottle/Plymouth|Plymouth]]',
	]);
	const oneOff = poured(top, { 0: beefeater.path }, { 0: '3 oz' }, true, true);
	assert.deepEqual(oneOff, ['Top with 3 oz [[Gin]] ([[Cocktails/bottle/Beefeater|Beefeater]])']);
	assert.equal(calledFor(oneOff[0]!), 'Top with 3 oz [[Gin]]');
	assert.deepEqual(poured(top, split, { 0: '3 oz' }, true, true), [
		'Top with 3 oz [[Gin]] (2 oz [[Cocktails/bottle/Beefeater|Beefeater]], 1 oz [[Cocktails/bottle/Plymouth|Plymouth]])',
	]);
	assert.deepEqual(poured(top, {}, { 0: '3 oz' }, false), ['Top with 3 oz [[Gin]]']);
	// Blank, a choice waiting for an amount isn't what was poured.
	assert.deepEqual(poured(top, { 0: beefeater.path }), top);
	assert.deepEqual(poured(top, split), top);
});

void test('exact details name the bottle poured and keep the words around it', () => {
	assert.deepEqual(
		poured(
			[
				'2 oz London dry [[Gin|gin]]',
				'1 oz [[Plymouth]]',
				'2 dashes [[Aromatic Bitters]]',
				'¾ oz [[Lime Juice]]',
				'Lime wheel',
			],
			{ 0: beefeater.path, 1: plymouth.path, 3: SKIP_LINE },
			{ 0: '2¼ oz', 2: '3 dashes', 3: '½ oz' },
		),
		[
			'2¼ oz London dry [[Cocktails/bottle/Beefeater|Beefeater]]',
			'1 oz [[Plymouth]]',
			'3 dashes [[Cocktails/bottle/Angostura|Angostura]]',
			'½ oz [[Lime Juice]]',
			'Lime wheel',
		],
	);
});

void test('exact details settle ranges, alternatives, and splits', () => {
	assert.deepEqual(
		poured(['1–2 oz [[Gin]]', '1 oz [[Gin]] or [[Rye]]', '2 oz [[Gin]]'], {
			0: beefeater.path,
			1: overholt.path,
			2: [
				{ path: beefeater.path, amount: '1.5 oz' },
				{ path: plymouth.path, amount: '15 ml' },
			],
		}),
		[
			'1½ oz [[Cocktails/bottle/Beefeater|Beefeater]]',
			'1 oz [[Cocktails/bottle/Old Overholt|Old Overholt]]',
			'1½ oz [[Cocktails/bottle/Beefeater|Beefeater]]',
			'15 ml [[Cocktails/bottle/Plymouth|Plymouth]]',
		],
	);
});

void test('a one-off keeps what it called for beside what was poured, and saves without the bottles', () => {
	const entered = [
		'2 oz London dry [[Gin|gin]], chilled',
		'1 oz [[Plymouth]]',
		'1 oz [[Beefeater]]',
		'1 oz [[Gin]] or [[Rye]]',
		'2 oz [[Gin]]',
		'2 dashes [[Aromatic Bitters]]',
		'Lime wheel',
	];
	const split = (second: string) => [
		{ path: beefeater.path, amount: '1½ oz' },
		{ path: plymouth.path, amount: second },
	];
	const choices = { 0: beefeater.path, 1: plymouth.path, 2: plymouth.path, 3: overholt.path, 4: split('½ oz') };
	const lines = poured(entered, choices, {}, true, true);
	assert.deepEqual(lines, [
		'2 oz London dry [[Gin|gin]] ([[Cocktails/bottle/Beefeater|Beefeater]]), chilled',
		'1 oz [[Plymouth]]',
		'1 oz [[Beefeater]] ([[Cocktails/bottle/Plymouth|Plymouth]])',
		'1 oz [[Gin]] or [[Rye]] ([[Cocktails/bottle/Old Overholt|Old Overholt]])',
		'2 oz [[Gin]] (1½ oz [[Cocktails/bottle/Beefeater|Beefeater]], ½ oz [[Cocktails/bottle/Plymouth|Plymouth]])',
		'2 dashes [[Aromatic Bitters]] ([[Cocktails/bottle/Angostura|Angostura]])',
		'Lime wheel',
	]);
	assert.deepEqual(lines.map(calledFor), entered);
	assert.match(poured(['2 oz [[Gin]]'], { 0: split('1 oz') }, {}, true, true)[0]!, /^2½ oz \[\[Gin\]\] \(/);
	// Words you put in parentheses yourself stay.
	assert.equal(calledFor('1 oz [[Gin]] (or [[Rye]])'), '1 oz [[Gin]] (or [[Rye]])');
	assert.equal(calledFor('1 oz [[Gin]] (chilled)'), '1 oz [[Gin]] (chilled)');
});

void test('without exact details only changed amounts are written', () => {
	assert.deepEqual(
		poured(['1–2 oz [[Gin]]', '1 oz [[Gin]]'], { 0: beefeater.path, 1: plymouth.path }, { 1: '1¼ oz' }, false),
		['1–2 oz [[Gin]]', '1¼ oz [[Gin]]'],
	);
});

void test('a changed amount on an ordinary line is what stock loses', () => {
	const content = '### Ingredients\n- 2 oz [[Gin]]\n';
	const lines = classifyLoggingLines(content, notes, sources, resolve);
	const pick = new Map([[1, beefeater.path]]);
	const plan = planLogging(lines, sources, pick, 2, 'oz', new Map(), new Map([[1, '50 ml']]));
	assert.equal(plan.changes[0]!.consumedMl, 100);
	assert.equal(planLogging(lines, sources, pick, 1, 'oz', new Map(), new Map([[1, '']])).errors.length, 1);
});

void test('an unreadable amount stops the log even when its bottle isn’t tracked in mL', () => {
	const tracked = { note: beefeater, fields: { [PROP.kind]: 'bottle', [PROP.stockTracking]: 'status' } };
	const lines = classifyLoggingLines('### Ingredients\n- 2 oz [[Gin]]\n', notes, sources, resolve);
	const pick = new Map([[1, beefeater.path]]);
	const plan = planLogging(lines, [tracked], pick, 1, 'oz', new Map(), new Map([[1, 'abc']]));
	assert.deepEqual(plan.errors, ['Beefeater: Enter an amount in mL or oz.']);
});

void test('a dash doesn’t name an empty bottle', () => {
	const content = '### Ingredients\n- 2 dashes [[Aromatic Bitters]]\n';
	const empty = {
		note: angostura,
		fields: { [PROP.stockTracking]: 'volume', [PROP.open]: 0, [PROP.availability]: 'Have' },
	};
	const written = pouredLines({
		content,
		lines: classifyLoggingLines(content, notes, [empty], resolve),
		sources: [empty],
		selections: new Map(),
		amounts: new Map(),
		unit: 'oz',
		exact: true,
	});
	assert.deepEqual(written, ['2 dashes [[Aromatic Bitters]]']);
});

void test('what was poured is a list under the made sentence', () => {
	const lines = ['1 oz [[Beefeater]]', 'Orange peel'];
	const link = '[[Cocktails/recipe/Negroni|Negroni]]';
	assert.equal(dailyLogLine(negroni, 1, undefined, { style: 'none', lines }), `Made a ${link}.`);
	assert.equal(
		dailyLogLine(negroni, 2, '≈ 1.6 drinks', { style: 'list', lines }),
		`Made 2 servings of ${link} (≈ 1.6 drinks):\n- 1 oz [[Beefeater]]\n- Orange peel`,
	);
	assert.equal(
		dailyLogText(negroni, 1, undefined, { style: 'list', lines }),
		'Made a Negroni:\n- 1 oz Beefeater\n- Orange peel',
	);
});

void test('a listed entry counts as its recipe, not as the recipes it pours', () => {
	const falernum = note('recipe', 'Falernum');
	const entry = dailyLogLine(negroni, 1, '≈ 1.6 drinks', { style: 'list', lines: ['½ oz house-made [[Falernum]]'] });
	assert.equal(hasDailyLog(entry, negroni), true);
	assert.equal(hasDailyLog(entry, falernum), false);
	assert.equal(hasDailyLog(`${entry}\n\n- Made a [[Falernum]].`, falernum), true);
});

void test('a blank line goes above an entry only where there isn’t one', () => {
	assert.deepEqual(appendDailyEntry('', 'Made.'), { content: 'Made.\n', spaced: false });
	assert.deepEqual(appendDailyEntry('A', 'Made.'), { content: 'A\n\nMade.\n', spaced: true });
	assert.deepEqual(appendDailyEntry('A\n', 'Made.'), { content: 'A\n\nMade.\n', spaced: true });
	assert.deepEqual(appendDailyEntry('A\n\n', 'Made.'), { content: 'A\n\nMade.\n', spaced: false });
	assert.deepEqual(appendDailyEntry('A\r\n\r\n', 'Made.'), { content: 'A\r\n\r\nMade.\n', spaced: false });
});

void test('undo keeps a blank line it didn’t add, or that separates later text', () => {
	assert.equal(removeDailyEntry('A\n\nMade.\n', 'Made.', true), 'A\n');
	assert.equal(removeDailyEntry('A\n\nMade.\n', 'Made.'), 'A\n\n');
	assert.equal(removeDailyEntry('A\n\nMade.\nB\n', 'Made.', true), 'A\n\nB\n');
	assert.equal(removeDailyEntry('A\n\nMade.\n\nB\n', 'Made.', true), 'A\n\nB\n');
});
