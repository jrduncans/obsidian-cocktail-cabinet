import assert from 'node:assert/strict';
import test from 'node:test';
import { scaledLine, splitAmounts, volumeAmount } from '../src/core/scaled-amount';
import { recipeVolumeMl } from '../src/core/recipe-amount';

void test('one serving, or no usable count, leaves the line as written', () => {
	assert.equal(scaledLine('13⁄4 oz/50 ml scotch', 2), '3½ oz/100 ml scotch');
	assert.equal(scaledLine('3/4 oz [[Lime Juice]]', 1), '3/4 oz [[Lime Juice]]');
	assert.equal(scaledLine('3/4 oz [[Lime Juice]]', Number.NaN), '3/4 oz [[Lime Juice]]');
	assert.equal(scaledLine('3/4 oz [[Lime Juice]]', 0), '3/4 oz [[Lime Juice]]');
});

void test('amounts multiply, with fraction characters where exact', () => {
	assert.equal(scaledLine('¾ oz [[Lime Juice]]', 3), '2¼ oz [[Lime Juice]]');
	assert.equal(scaledLine('1 1/2 oz gin', 2), '3 oz gin');
	assert.equal(scaledLine('.75 oz lemon', 2), '1½ oz lemon');
	assert.equal(scaledLine('⅓ oz syrup', 2), '⅔ oz syrup');
	assert.equal(scaledLine('¾ oz syrup', 1.5), '1⅛ oz syrup');
	assert.equal(scaledLine('22,5 ml syrup', 3), '67.5 ml syrup');
	assert.equal(scaledLine('1.3 oz rum', 3), '3.9 oz rum');
});

void test('restated volumes, echoes, ranges, and qualifiers all scale', () => {
	assert.equal(scaledLine('¾ oz (22.5 ml) lime', 3), '2¼ oz (67.5 ml) lime');
	assert.equal(scaledLine('1 oz / 30 ml gin', 2), '2 oz / 60 ml gin');
	assert.equal(scaledLine('1–2 dashes bitters', 2), '2–4 dashes bitters');
	assert.equal(scaledLine('scant 1 oz rum', 2), 'scant 2 oz rum');
	assert.equal(scaledLine('1 heaping ounce rum', 2), '2 heaping ounces rum');
	assert.equal(scaledLine('1/8 teaspoon (8 drops) saline', 2), '¼ teaspoon (16 drops) saline');
});

void test('a singular unit takes its plural above one', () => {
	assert.equal(scaledLine('1 dash [[Angostura]]', 2), '2 dashes [[Angostura]]');
	assert.equal(scaledLine('1 Barspoon sugar', 3), '3 Barspoons sugar');
	assert.equal(scaledLine('1 sprig mint', 2), '2 sprigs mint');
	assert.equal(scaledLine('1 dash bitters', 0.5), '½ dash bitters');
});

void test('a line with no amount it reads gains a multiplier', () => {
	assert.equal(scaledLine('Garnish: lime wheel', 2), 'Garnish: lime wheel × 2');
	assert.equal(scaledLine('1 egg white', 1.5), '1 egg white × 1½');
});

void test('a volume is written in the preferred unit and reads back to the same pour', () => {
	const ml = recipeVolumeMl('1 1/2 oz')!;
	assert.equal(volumeAmount(ml, 'oz'), '1½ oz');
	assert.equal(volumeAmount(ml, 'ml'), '44.4 ml');
	assert.equal(volumeAmount(30, 'ml'), '30 ml');
	assert.equal(volumeAmount(recipeVolumeMl('3/4 oz')!, 'oz'), '¾ oz');
	assert.equal(volumeAmount(30, 'oz'), '1.01 oz');
	assert.ok(Math.abs(recipeVolumeMl(volumeAmount(ml, 'oz'))! - ml) < 1e-9);
});

void test('a split starts in amounts a jigger measures, adding up to the line', () => {
	const oz = (amount: string) => recipeVolumeMl(amount)!;
	assert.deepEqual(splitAmounts(oz('3/4 oz'), 'oz'), ['½ oz', '¼ oz']);
	assert.deepEqual(splitAmounts(oz('1 1/2 oz'), 'oz'), ['¾ oz', '¾ oz']);
	assert.deepEqual(splitAmounts(oz('1 oz'), 'oz'), ['½ oz', '½ oz']);
	assert.deepEqual(splitAmounts(oz('1 1/4 oz'), 'oz'), ['¾ oz', '½ oz']);
	assert.deepEqual(splitAmounts(oz('7/8 oz'), 'oz'), ['½ oz', '⅜ oz']);
	assert.deepEqual(splitAmounts(oz('1/4 oz'), 'oz'), ['⅛ oz', '⅛ oz']);
	assert.deepEqual(splitAmounts(45, 'ml'), ['25 ml', '20 ml']);
	assert.deepEqual(splitAmounts(30, 'ml'), ['15 ml', '15 ml']);
	assert.deepEqual(splitAmounts(7.5, 'ml'), ['3.8 ml', '3.8 ml']);
});
