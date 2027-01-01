import type { Setting } from 'obsidian';

/**
 * Ticks on the log review's ingredient rows, to keep your place while making the drink. They're only a
 * guide: nothing ticked or unticked changes what **Log** writes, and they last while the review is open.
 */
export class LogChecklist {
	private checked = new Set<number>();
	/** Writes each row's name for a number of servings. */
	private names: ((servings: number) => void)[] = [];

	/** After the recipe is read again, keep the ticks on lines that still read the same. */
	carryOver(before: ReadonlyMap<number, string>, after: ReadonlyMap<number, string>) {
		this.checked = new Set([...this.checked].filter((id) => before.get(id) === after.get(id)));
	}

	reset() {
		this.checked.clear();
	}

	/** Start a redraw: rows from the last one are gone. */
	clearRows() {
		this.names = [];
	}

	/** Give a row its tick, and its name for `servings`. */
	add(row: Setting, id: number, label: string, servings: number, name: (servings: number) => void) {
		const box = createEl('input', { type: 'checkbox', cls: 'cocktail-cabinet-log-check' });
		box.checked = this.checked.has(id);
		box.setAttribute('aria-label', `Done: ${label}`);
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
			if (event.targetNode?.instanceOf(HTMLInputElement)) return;
			box.checked = !box.checked;
			box.dispatchEvent(new Event('change'));
		});
		this.names.push(name);
		name(servings);
	}

	setServings(servings: number) {
		for (const name of this.names) name(servings);
	}
}
