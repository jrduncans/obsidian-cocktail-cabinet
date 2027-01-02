import type { Setting } from 'obsidian';

/**
 * A log row's name with its amount as a field: what you pour for every serving, in your unit. Returns what
 * writes it again for a number of servings.
 */
export function renderLogAmount(
	row: Setting,
	options: {
		wording: string;
		/** The recipe's amount, which a blank field goes back to, or what to enter when it gives none. */
		recipe: (servings: number) => string;
		amount: (servings: number) => string;
		/** Takes what's typed, or returns `false` while the log can't change. */
		type: (typed: string) => boolean;
	},
): (servings: number) => void {
	row.nameEl.empty();
	row.nameEl.addClass('cocktail-cabinet-log-name');
	const input = row.nameEl.createEl('input', { type: 'text', cls: 'cocktail-cabinet-log-amount' });
	input.setAttribute('aria-label', `Amount of ${options.wording}`);
	row.nameEl.createSpan({ text: options.wording });
	let shownFor = 1;
	const fit = () =>
		input.style.setProperty('--cocktail-cabinet-amount-length', String(Math.max(6, input.value.length)));
	const show = (servings: number) => {
		shownFor = servings;
		input.value = options.amount(servings);
		input.placeholder = options.recipe(servings);
		fit();
	};
	input.addEventListener('input', () => {
		if (options.type(input.value)) fit();
		else show(shownFor);
	});
	// Leaving the field writes it out in full: `3/4` becomes `¾ oz`, and blank the recipe's amount.
	input.addEventListener('change', () => show(shownFor));
	return show;
}
