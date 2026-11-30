import assert from 'node:assert/strict';
import test from 'node:test';
import { recipeVolumeMl } from '../src/core/recipe-amount';
import { followingAmount, ranOutParts, relinkedAmounts, splitTotal } from '../src/core/split-parts';

const oz = (amount: string) => recipeVolumeMl(amount)!;
const part = (amount: string) => ({ path: null, amount });

void test('the total says how the parts compare with the line', () => {
	assert.deepEqual(splitTotal(oz('1 1/2 oz'), [part('3/4 oz'), part('3/4 oz')], 'oz'), {
		text: '1½ of 1½ oz',
		matches: true,
	});
	assert.deepEqual(splitTotal(oz('1 1/2 oz'), [part('1 oz'), part('1/4 oz')], 'oz'), {
		text: '1¼ of 1½ oz, ¼ oz under',
		matches: false,
	});
	assert.deepEqual(splitTotal(45, [part('30 ml'), part('20')], 'ml'), {
		text: '50 of 45 mL, 5 mL over',
		matches: false,
	});
	// An amount it can't read counts as nothing.
	assert.equal(splitTotal(oz('1 oz'), [part('1 oz'), part('a splash')], 'oz').matches, true);
});

void test('in a linked two-part split, editing either part sets the other to the rest of the line', () => {
	const line = oz('3/4 oz');
	assert.equal(followingAmount(line, [part('5/8 oz'), part('1/4 oz')], 0, 'oz', true), '⅛ oz');
	assert.equal(followingAmount(line, [part('1/2 oz'), part('1/2 oz')], 1, 'oz', true), '¼ oz');
	// Every edit follows, not only the first.
	assert.equal(followingAmount(line, [part('1/4 oz'), part('1/8 oz')], 0, 'oz', true), '½ oz');
	assert.equal(followingAmount(line, [part('1 oz'), part('1/4 oz')], 0, 'oz', true), '0 oz');
	assert.equal(followingAmount(line, [part('nope'), part('1/4 oz')], 0, 'oz', true), null);
});

void test('unlinked, or with three parts, nothing follows', () => {
	const line = oz('3/4 oz');
	assert.equal(followingAmount(line, [part('5/8 oz'), part('1/4 oz')], 0, 'oz', false), null);
	assert.equal(followingAmount(line, [part('1/4 oz'), part(''), part('')], 0, 'oz', true), null);
});

void test('linking again makes the parts add up', () => {
	const line = oz('3/4 oz');
	assert.deepEqual(relinkedAmounts(line, [part('1/2 oz'), part('1/2 oz')], 'oz'), ['1/2 oz', '¼ oz']);
	assert.deepEqual(relinkedAmounts(line, [part(''), part('1/4 oz')], 'oz'), ['½ oz', '1/4 oz']);
	assert.equal(relinkedAmounts(line, [part(''), part('')], 'oz'), null);
});

void test('ran out partway starts from what is open, in whole jigger steps, and the topper takes the rest', () => {
	const line = oz('1 1/2 oz');
	const start = (open: number, servings = 1, ml = line, unit: 'oz' | 'ml' = 'oz') =>
		ranOutParts('a.md', ml, open, servings, unit).map((item) => item.amount);
	assert.deepEqual(
		ranOutParts('a.md', line, 20, 1, 'oz').map((item) => item.path),
		['a.md', null],
	);
	assert.deepEqual(start(20), ['¾ oz', '¾ oz']);
	assert.deepEqual(start(30, 2), ['½ oz', '1 oz']);
	// At least one step, and at least one left for the topper.
	assert.deepEqual(start(5), ['¼ oz', '1¼ oz']);
	assert.deepEqual(start(20, 1, oz('3/4 oz')), ['½ oz', '¼ oz']);
	assert.deepEqual(start(2, 1, 45, 'ml'), ['5 ml', '40 ml']);
	assert.deepEqual(start(18, 1, 45, 'ml'), ['20 ml', '25 ml']);
});

void test('ran out partway starts as a split does when the record has nothing open or covers the line', () => {
	const start = (line: string, open: number) =>
		ranOutParts('a.md', oz(line), open, 1, 'oz').map((item) => item.amount);
	assert.deepEqual(start('3/4 oz', 0), ['½ oz', '¼ oz']);
	assert.deepEqual(start('1 1/2 oz', 0), ['¾ oz', '¾ oz']);
	assert.deepEqual(start('1 1/2 oz', 300), ['¾ oz', '¾ oz']);
	assert.deepEqual(start('1 oz', 30), ['½ oz', '½ oz']);
	// Too small for two steps: halved, as a split is.
	assert.deepEqual(start('1/4 oz', 3), ['⅛ oz', '⅛ oz']);
});
