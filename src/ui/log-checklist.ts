import type { Setting } from 'obsidian';
import { scaledLine } from '../core/scaled-amount';

/**
 * Ticks on the log review's ingredient rows, to keep your place while making the drink. They're only a
 * guide: nothing ticked or unticked changes what **Log** writes, and they last while the review is open.
 */
export class LogChecklist {
	private checked = new Set<number>();
	private rows = new Map<number, { nameEl: HTMLElement; text: string }>();

	constructor(private label: (text: string) => string) {}

	/** After the recipe is read again, keep the ticks on lines that still read the same. */
	carryOver(before: ReadonlyMap<number, string>, after: ReadonlyMap<number, string>) {
		this.checked = new Set([...this.checked].filter((id) => before.get(id) === after.get(id)));
	}

	reset() {
		this.checked.clear();
	}

	/** Start a redraw: rows from the last one are gone. */
	clearRows() {
		this.rows.clear();
	}

	/** Give a row its tick and its amount for `servings`. */
	add(row: Setting, id: number, text: string, servings: number) {
		const box = createEl('input', { type: 'checkbox', cls: 'cocktail-cabinet-log-check' });
		box.checked = this.checked.has(id);
		box.setAttribute('aria-label', `Done: ${this.label(text)}`);
		row.setClass('cocktail-cabinet-log-row');
		// Inside the name's block, so it stays beside the name where phones stack a row's picker below it.
		row.infoEl.prepend(box);
		const show = () => row.settingEl.toggleClass('is-checked', box.checked);
		show();
		box.addEventListener('change', () => {
			if (box.checked) this.checked.add(id);
			else this.checked.delete(id);
			show();
		});
		// The ingredient's name ticks it too, a bigger target while pouring.
		row.infoEl.addEventListener('click', (event) => {
			if (event.target === box) return;
			box.checked = !box.checked;
			box.dispatchEvent(new Event('change'));
		});
		this.rows.set(id, { nameEl: row.nameEl, text });
		row.nameEl.setText(this.label(scaledLine(text, servings)));
	}

	setServings(servings: number) {
		for (const { nameEl, text } of this.rows.values()) nameEl.setText(this.label(scaledLine(text, servings)));
	}
}
