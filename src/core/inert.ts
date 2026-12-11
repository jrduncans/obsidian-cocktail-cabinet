import type { RecipeImport } from './recipe-import';

/**
 * Recipe text from outside the vault (a fetched page, pasted text, or an agent's CLI call) kept as text in
 * the note (docs/import.md#web-pages). Markup in it would otherwise act whenever the note is viewed: HTML
 * and Markdown images load from the web, `![[note]]` shows another note, and code blocks run in plugins such
 * as Dataview (`dataviewjs`) or Templater (`<%* %>`). Each is shown as written instead.
 *
 * Every pattern takes a backslash together with the character after it, so a page's own escape (`\<`) stays
 * as written while an escaped backslash (`\\<`) can't leave the markup after it live. No pattern can scan
 * past where another match could start, which keeps escaping linear on hostile text.
 */

/** An HTML tag's or Templater command's opening `<`. */
const TAG_START = /\\[\s\S]|<(?=[A-Za-z!/?%])/g;
/** A Markdown image, `![text](url)`; text and URL with no brackets or parentheses of their own. */
const IMAGE = /\\[\s\S]|!\[([^[\]\n]*)\]\(([^()\n]*)\)/g;
/** Any other image or embed's opening `![` or `![[`. */
const IMAGE_START = /\\[\s\S]|!(\[+)/g;
/** A backtick, which starts inline code or a fence, or a tilde fence. */
const CODE = /\\[\s\S]|`|~{3,}/g;

const escaped = (match: string) => match.startsWith('\\');

/** One piece of outside text, shown as written in a note. */
export function inertText(text: string): string {
	// Inside an image, a backslash is the page's own text, not an escape of what follows it.
	const literal = (part: string) => part.replace(/\\/g, '\\\\');
	return (
		text
			.replace(TAG_START, (match) => (escaped(match) ? match : '&lt;'))
			// An image's text and URL are escaped too: escaping the "!" alone would leave a link to the image,
			// and Obsidian links a bare URL unless the colon after its scheme is escaped.
			.replace(IMAGE, (match, words: string, url: string) =>
				escaped(match) ? match : `\\!\\[${literal(words)}\\](${literal(url).replace(/:\/\//g, '\\://')})`,
			)
			.replace(IMAGE_START, (match, run: string) => (escaped(match) ? match : `\\!${'\\['.repeat(run.length)}`))
			.replace(CODE, (match) => (escaped(match) ? match : `\\${match}`))
	);
}

/**
 * Text without tags or any "<": a tag's text goes with it, while text after a "<" that no ">" closes stays.
 * One pass over the characters, so removing a tag can't join the text around it into another.
 */
function withoutTags(text: string): string {
	let kept = '';
	let tag: string | null = null;
	for (const character of text) {
		if (character === '<') {
			// An earlier "<" that never closed was just a character: its text stays.
			if (tag !== null) kept += tag;
			tag = '';
		} else if (tag === null) kept += character;
		else if (character === '>') tag = null;
		else tag += character;
	}
	return tag === null ? kept : kept + tag;
}

/** A recipe from outside the vault, its text shown as written. The name, which becomes a filename, loses tags. */
export function inert(recipe: RecipeImport): RecipeImport {
	return {
		...recipe,
		name: withoutTags(recipe.name).replace(/\s+/g, ' ').trim(),
		ingredients: recipe.ingredients.map((line) => ({ amount: inertText(line.amount), text: inertText(line.text) })),
		method: inertText(recipe.method),
		description: inertText(recipe.description),
		tastingNotes: inertText(recipe.tastingNotes),
	};
}
