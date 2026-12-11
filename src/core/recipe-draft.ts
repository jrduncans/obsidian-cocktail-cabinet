import type { CabinetNote, NoteDraft } from './schema';
import { parseRating, wikiLink } from './schema';
import { exactIngredient, parseRecipeText, recipeIngredientNotes, suggestIngredient } from './recipe-import';
import type { RecipeImport } from './recipe-import';
import { fractionAmount, splitEcho } from './recipe-amount';
import { inert } from './inert';
import { splitTags, uniqueTags } from './recipe-tags';
import { rememberedNote } from './written-as';
import { joinWordingLink, wholeLinkSource, wordingLink } from './link-text';
import type { LinkTextLevel } from './link-text';

/** A recipe line as created: linked from a remembered wording or an exact name, or plain with suggestions to review. */
export interface DraftLine {
	/** The line as written in the note, without the list marker. */
	text: string;
	/** The ingredient's wording, what a link's display text would be. */
	wording: string;
	link?: CabinetNote;
	/** How the line was linked: a remembered wording (`cc-written-as`), or a note's exact name or alias. */
	linkedBy?: 'remembered' | 'exact';
	suggestions: CabinetNote[];
}

export interface RecipeDraft {
	draft: NoteDraft;
	lines: DraftLine[];
	warnings: string[];
}

/**
 * A recipe note from recipe text, as Add recipe would save it without changes: the text read as
 * pasted text is, an echoed volume kept with the amount, and only remembered wordings and exact names linked
 * (docs/import.md#agents, docs/cabinet-design.md#exact-matches).
 */
export interface DraftOptions {
	name?: string;
	source?: string;
	rating?: string;
	/** Write fluid-ounce amounts with fraction characters (the Fraction characters setting). */
	fractions?: boolean;
	/** The Link text setting, for lines linked by an exact name; without it they keep the recipe's wording. */
	linkText?: LinkTextLevel;
}

export function draftFromText(text: string, notes: readonly CabinetNote[], options: DraftOptions = {}): RecipeDraft {
	// Agents pass text they copied from a page, so it's kept as text as pasted text is.
	const recipe = inert(parseRecipeText(text));
	return draftFromImport(recipe, notes, options);
}

export function draftFromImport(
	recipe: RecipeImport,
	notes: readonly CabinetNote[],
	options: DraftOptions = {},
): RecipeDraft {
	const name = (options.name ?? recipe.name).trim();
	if (!name) throw new Error('The recipe has no name. Give one with name=, or start the text with it.');
	if (!recipe.ingredients.length)
		throw new Error('No ingredient lines found. Use one ingredient per line, or add an Ingredients heading.');
	let rating: number | null = null;
	if (options.rating !== undefined) {
		const parsed = parseRating(options.rating);
		if (parsed === undefined) throw new Error('Give rating= as a whole number from 1 to 5.');
		rating = parsed;
	}
	const ingredientNotes = recipeIngredientNotes(notes);
	const lines = recipe.ingredients.map(({ amount, text: rest }): DraftLine => {
		const { lead, wording } = amount ? splitEcho(rest) : { lead: '', wording: rest.trim() };
		const prefix = [options.fractions ? fractionAmount(amount) : amount, lead].filter(Boolean).join(' ');
		const remembered = /\[\[/.test(wording) ? undefined : rememberedNote(wording, ingredientNotes);
		const link = remembered ?? exactIngredient(wording, ingredientNotes);
		// A remembered wording keeps its words; an exact name follows the Link text setting, as the form does.
		const written = !link
			? wording
			: !remembered && options.linkText
				? joinWordingLink(
						wordingLink(wording, link, wholeLinkSource(wording, link, options.linkText)),
						link.path,
					)
				: wikiLink(link.path, wording);
		return {
			text: [prefix, written].filter(Boolean).join(' '),
			wording,
			...(link ? { link, linkedBy: remembered ? 'remembered' : 'exact' } : {}),
			suggestions: link || /\[\[/.test(wording) ? [] : suggestIngredient(wording, ingredientNotes),
		};
	});
	// As in the recipe form, tags ending Tasting Notes move into the tags property.
	const tasting = splitTags(recipe.tastingNotes);
	const tags = uniqueTags(tasting.tags);
	return {
		draft: {
			kind: 'recipe',
			name,
			ingredients: lines.map((line) => line.text),
			method: recipe.method,
			description: recipe.description,
			tastingNotes: tasting.text,
			properties: {
				source: (options.source ?? recipe.source).trim() || null,
				rating,
				tags: tags.length ? tags : null,
			},
		},
		lines,
		warnings: recipe.warnings,
	};
}
