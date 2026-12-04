import { drinksCount } from './alcohol-estimate';
import type { STANDARD_DRINK_GRAMS } from './alcohol-estimate';
import { compareRecipes } from './availability-lists';
import type { RecipeEntry } from './availability-lists';

/** How recipes sort within each status; each has one direction. See docs/availability.md. */
export const RECIPE_SORTS = {
	rating: 'Highest rated',
	'last-made': 'Least recently made',
	added: 'Recently added',
	alcohol: 'Lower alcohol',
} as const;
export type RecipeSort = keyof typeof RECIPE_SORTS;

/** A partial estimate is a lower bound, so it can't be ranked with complete ones. */
const rankedAlcohol = ({ alcohol }: RecipeEntry) => (alcohol && !alcohol.partial ? alcohol.ml : Infinity);

function bySort(left: RecipeEntry, right: RecipeEntry, sort: Exclude<RecipeSort, 'rating'>): number {
	switch (sort) {
		case 'last-made':
			return (left.lastMade ?? '').localeCompare(right.lastMade ?? '');
		case 'added':
			return (right.created ?? '').localeCompare(left.created ?? '');
		case 'alcohol': {
			const [a, b] = [rankedAlcohol(left), rankedAlcohol(right)];
			return a === b ? 0 : a - b;
		}
	}
}

/** Orders recipes of one status; ties go by rating, then name (Highest rated keeps `compareRecipes`' order). */
export function sortRecipes(entries: readonly RecipeEntry[], sort: RecipeSort): RecipeEntry[] {
	if (sort === 'rating') return [...entries].sort(compareRecipes);
	return [...entries].sort(
		(left, right) =>
			bySort(left, right, sort) ||
			(right.rating ?? 0) - (left.rating ?? 0) ||
			left.name.localeCompare(right.name),
	);
}

/** What a row shows for the sort, which already names it; empty for ratings, shown as stars. */
export function sortValue(entry: RecipeEntry, sort: RecipeSort, unit: keyof typeof STANDARD_DRINK_GRAMS): string {
	switch (sort) {
		case 'rating':
			return '';
		case 'last-made':
			return entry.lastMade ?? 'Never';
		case 'added':
			return entry.created ?? '';
		case 'alcohol':
			if (!entry.alcohol) return 'No estimate';
			return `${entry.alcohol.partial ? '≥ ' : ''}${drinksCount(entry.alcohol.ml, unit)}`;
	}
}
