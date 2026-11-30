import { Menu } from 'obsidian';
import { bottleStockText, formatMl, heldMl } from '../core/logging-stock';
import type { StockAfter, StockSource } from '../core/logging-stock';
import { PROP } from '../core/schema';

/**
 * What the log review says under an ingredient's row about one bottle as it is after pouring
 * (docs/emptying-bottles.md): what you told it, a question when the record says it's short, or an offer
 * to finish one that's nearly empty.
 */
export type BottleNow =
	| { kind: 'told'; source: StockSource; after: StockAfter }
	| { kind: 'short'; source: StockSource; neededMl: number }
	| { kind: 'nearly'; source: StockSource; leftMl: number };

/** Records or clears what you said about a bottle; `undefined` takes it back. */
export type SetAfter = (path: string, after: StockAfter | undefined) => void;

function volumeOf(source: StockSource): number | null {
	const volume = source.fields[PROP.volume];
	return source.note.kind === 'bottle' && typeof volume === 'number' && volume > 0 ? volume : null;
}

/** An amount left in words: percent full with mL for a bottle of known size, otherwise mL. */
function leftText(source: StockSource, ml: number): string {
	if (ml <= 0) return 'empty';
	const volume = volumeOf(source);
	return volume === null ? `${formatMl(ml)} mL` : bottleStockText(ml, 0, volume);
}

function linkButton(el: HTMLElement, text: string, onClick: () => void) {
	el.createEl('button', { text, cls: 'cocktail-cabinet-log-link' }).addEventListener('click', onClick);
}

export function renderBottleNow(el: HTMLElement, now: BottleNow, set: SetAfter, ranOut?: () => void) {
	const { source } = now;
	const name = source.note.name;
	const path = source.note.path;
	const line = el.createDiv({ cls: 'cocktail-cabinet-log-now' });
	if (now.kind === 'told') {
		line.createSpan({ text: `${name} will be set to ${leftText(source, now.after === 'empty' ? 0 : now.after)}.` });
		linkButton(line, now.after === 'empty' ? 'Not empty' : 'Change', () => set(path, undefined));
		return;
	}
	if (now.kind === 'nearly') {
		line.createSpan({ text: `Leaves ${formatMl(now.leftMl)} mL of ${name}.` });
		linkButton(line, 'It’s empty now', () => set(path, 'empty'));
		return;
	}
	renderShortQuestion(line, source, now.neededMl, set, ranOut);
}

/** The record says the bottle can't cover the pour: ask how much is left now, in words about the bottle. */
function renderShortQuestion(
	el: HTMLElement,
	source: StockSource,
	neededMl: number,
	set: SetAfter,
	ranOut?: () => void,
) {
	const name = source.note.name;
	const path = source.note.path;
	el.addClass('cocktail-cabinet-log-question');
	el.setAttribute('role', 'group');
	el.createEl('p', {
		text: `Your records show ${formatMl(heldMl(source))} mL of ${name}, less than the ${formatMl(neededMl)} mL this calls for. How much is left now?`,
	});
	const group = `cocktail-cabinet-left-${path}`;
	const option = (label: string) => {
		const row = el.createEl('label', { cls: 'cocktail-cabinet-log-answer' });
		const radio = row.createEl('input', { type: 'radio', attr: { name: group } });
		row.createSpan({ text: label });
		return { row, radio };
	};
	option('None, it’s empty').radio.addEventListener('change', () => set(path, 'empty'));
	const some = option('Some:');
	const volume = volumeOf(source);
	const input = some.row.createEl('input', {
		type: 'number',
		attr: { min: '0', step: 'any', max: volume === null ? null : '100', 'aria-label': `How much ${name} is left` },
	});
	some.row.createSpan({ text: volume === null ? 'mL' : '% full' });
	if (ranOut) option('It ran out partway, so I topped up…').radio.addEventListener('change', ranOut);
	const error = el.createEl('p', { cls: 'cocktail-cabinet-error', attr: { role: 'alert' } });
	input.addEventListener('focus', () => (some.radio.checked = true));
	some.radio.addEventListener('change', () => input.focus());
	input.addEventListener('change', () => {
		const value = input.value.trim() === '' ? NaN : Number(input.value);
		const ml = volume === null ? value : (value / 100) * volume;
		if (!Number.isFinite(ml) || ml < 0 || (volume !== null && value > 100)) {
			error.setText(volume === null ? 'Enter the mL left, 0 or more.' : 'Enter a percent from 0 to 100.');
			return;
		}
		set(path, ml);
	});
}

/** One bottle a row pours from, for the row menu's “The bottle now” items. */
export interface RowBottle {
	source: StockSource;
	empty: boolean;
}

/** The ⋯ menu on a measured row: how to pour it, then the bottle as it is now. */
export function showRowMenu(
	anchor: HTMLElement,
	options: {
		skipped: boolean;
		split: (() => void) | null;
		toggleSkip: () => void;
		bottles: RowBottle[];
		/** **It ran out partway, so I topped up…**, for a row pouring from one bottle. */
		ranOut: (() => void) | null;
		set: SetAfter;
	},
) {
	const menu = new Menu();
	menu.addItem((item) => item.setTitle('How to pour it').setIsLabel(true));
	if (options.split) {
		const split = options.split;
		menu.addItem((item) => item.setTitle('Split between bottles').setIcon('split').onClick(split));
	}
	menu.addItem((item) =>
		item
			.setTitle(options.skipped ? 'Take it from my stock' : 'Don’t take it from my stock')
			.setIcon(options.skipped ? 'package' : 'package-x')
			.onClick(options.toggleSkip),
	);
	if (options.bottles.length) {
		menu.addSeparator();
		menu.addItem((item) => item.setTitle('The bottle now').setIsLabel(true));
		for (const { source, empty } of options.bottles)
			menu.addItem((item) =>
				item
					.setTitle(options.bottles.length === 1 ? 'It’s empty now' : `${source.note.name} is empty now`)
					.setChecked(empty)
					.onClick(() => options.set(source.note.path, empty ? undefined : 'empty')),
			);
		if (options.ranOut) {
			const ranOut = options.ranOut;
			menu.addItem((item) => item.setTitle('It ran out partway, so I topped up…').onClick(ranOut));
		}
	}
	const rect = anchor.getBoundingClientRect();
	menu.showAtPosition({ x: rect.left, y: rect.bottom }, anchor.doc);
}
