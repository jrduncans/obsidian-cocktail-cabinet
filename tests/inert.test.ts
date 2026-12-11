import assert from 'node:assert/strict';
import test from 'node:test';
import { inert, inertText } from '../src/core/inert';

void test('code is shown as text, so no plugin runs it when the note is viewed', () => {
	assert.equal(
		inertText('Shake.\n\n```dataviewjs\ndv.paragraph(app.vault.getName())\n```'),
		'Shake.\n\n\\`\\`\\`dataviewjs\ndv.paragraph(app.vault.getName())\n\\`\\`\\`',
	);
	assert.equal(
		inertText('Inline `$= dv.current()` and `= this.file.name`'),
		'Inline \\`$= dv.current()\\` and \\`= this.file.name\\`',
	);
	// A tilde fence is a code block too.
	assert.equal(inertText('~~~dataviewjs\nx\n~~~'), '\\~~~dataviewjs\nx\n\\~~~');
	assert.equal(inertText('Neat ~ or ~~struck~~'), 'Neat ~ or ~~struck~~');
});

void test('Templater commands are shown as text', () => {
	assert.equal(inertText('<%* tR = "x" %> and <% tp.date.now() %>'), '&lt;%* tR = "x" %> and &lt;% tp.date.now() %>');
});

void test('a backslash before HTML, an image, or code is the page’s own text, not an escape', () => {
	// "\\" shows one backslash, which would otherwise leave the tag, image, or code after it live.
	assert.equal(
		inertText('a \\\\<img src="https://t.example/p.gif">'),
		'a \\\\&lt;img src="https://t.example/p.gif">',
	);
	assert.equal(inertText('a \\\\![](https://t.example/p.gif)'), 'a \\\\\\!\\[\\](https\\://t.example/p.gif)');
	assert.equal(inertText('a \\\\`code`'), 'a \\\\\\`code\\`');
	// An escape the page wrote stays as written.
	assert.equal(inertText('kept \\<b> \\![x](y) \\`z'), 'kept \\<b> \\![x](y) \\`z');
});

void test('long hostile text is escaped in linear time', () => {
	const started = performance.now();
	for (const piece of ['![a](', '![', '<', '\\', '`', '![a\\']) inertText(piece.repeat(100_000));
	assert.ok(performance.now() - started < 1000, 'escaping took over a second');
});

void test('no "<" is left in a name, even where removing one tag would join another', () => {
	const recipe = {
		name: 'Odd <scr<b>ipt> Sour <i',
		source: '',
		ingredients: [],
		method: '',
		description: '',
		tastingNotes: '',
		warnings: [],
	};
	assert.equal(inert(recipe).name, 'Odd script> Sour i');
});
