import { ExtraButtonComponent, Modal, Notice, Setting } from 'obsidian';
import type { ButtonComponent, DropdownComponent, TextComponent, ToggleComponent } from 'obsidian';
import { dailyLogText } from '../core/logging-daily';
import type { DailyAlcohol } from '../core/logging-daily';
import { oneOffDailyText } from '../core/one-off';
import type { OneOff } from '../core/one-off';
import { SKIP_LINE } from '../core/logging-lines';
import type { SkippedLine } from '../core/logging-lines';
import { ingredientLines, ingredientParts, linkedLinePreview } from '../core/unlinked-lines';
import { drinksText, estimateText } from '../core/alcohol-estimate';
import type { Estimate } from '../core/alcohol-estimate';
import { readRecipeSections } from '../core/recipe-sections';
import { DILUTION_PROP } from '../vault/recipe-sync';
import { localDate } from '../core/notes';
import { partAmount, planLogging } from '../core/logging-plan';
import { splitAmounts, volumeAmount } from '../core/scaled-amount';
import type { LinePart, LineSelection } from '../core/logging-plan';
import { bottleStockText, formatMl, nearlyEmpty, openNowMl } from '../core/logging-stock';
import { followingAmount, ranOutParts, relinkedAmounts, splitTotal } from '../core/split-parts';
import type { StockAfter } from '../core/logging-stock';
import { PROP } from '../core/schema';
import type { CabinetNote } from '../core/schema';
import type { CountedLine } from '../core/logging-lines';
import { LoggingStore, LoggingWriteError } from '../vault/logging-store';
import type { LoggingReview } from '../vault/logging-store';
import type CocktailCabinetPlugin from '../main';
import { NotePicker } from './picker';
import type { RecipeLinkStore } from '../vault/recipe-links';
import { showLinkMenu } from './link-choice';
import { LinkTextModal } from './link-text';
import { defaultLinkSource, wordingLink } from '../core/link-text';
import { undoNotice } from './undo-log-modal';
import { LogChecklist } from './log-checklist';
import { LogRecipeText } from './log-recipe-text';
import { renderBottleNow, showRowMenu } from './log-bottle-now';
import type { BottleNow } from './log-bottle-now';

/** Dropdown value that opens a search of every source. */
const OTHER = '__another__';

/** Each ingredient line's text by its line number, to tell which lines still read the same. */
function lineTexts(review: LoggingReview): Map<number, string> {
	return new Map(
		[...review.lines.counted, ...review.lines.skipped].flatMap((line) =>
			line.id === undefined ? [] : [[line.id, line.text] as [number, string]],
		),
	);
}

function ingredientLabel(text: string): string {
	return text.replace(/\[\[([^\]]+)\]\]/g, (_link, target: string) =>
		target.includes('|') ? target.split('|').at(-1)! : target.split('/').at(-1)!,
	);
}

export class LoggingModal extends Modal {
	private review?: LoggingReview;
	private servings = 1;
	private selections = new Map<number, LineSelection>();
	/** What you said about a bottle after pouring, by path: **It's empty now**, or the amount left. */
	private after = new Map<string, StockAfter>();
	/** Under each measured row, where the review says something about the bottle it pours from. */
	private rowNotes = new Map<number, HTMLElement>();
	/** Each split line's part pickers, so **It ran out partway** can open the topper's. */
	private partSelects = new Map<number, HTMLSelectElement[]>();
	/** Two-part splits whose amounts are linked, adding up to the line: **It ran out partway** starts linked. */
	private linked = new Set<number>();
	/** A range line's pour per serving as typed, starting at its midpoint. */
	private amounts = new Map<number, string>();
	private addDaily = true;
	private date = localDate();
	private dateRequest = 0;
	private busy = false;
	private terminal = false;
	private closed = false;
	private notice = '';
	private previewEl!: HTMLElement;
	private messageEl!: HTMLElement;
	private applyButton!: ButtonComponent;
	private dailySetting?: Setting;
	private dailyToggle?: ToggleComponent;
	private checklist = new LogChecklist(ingredientLabel);
	private recipeText = new LogRecipeText(this.app);

	private recipe?: CabinetNote;
	private oneOff?: OneOff;

	/** A one-off can go `back` to its ingredients, keeping what was entered. */
	constructor(
		private plugin: CocktailCabinetPlugin,
		private logger: LoggingStore,
		private links: RecipeLinkStore,
		subject: CabinetNote | OneOff,
		private back?: (oneOff: OneOff) => void,
	) {
		super(plugin.app);
		if ('lines' in subject) this.oneOff = subject;
		else this.recipe = subject;
	}

	private read(): Promise<LoggingReview> {
		return this.oneOff
			? this.logger.reviewOneOff(this.oneOff, this.date)
			: this.logger.review(this.recipe!, this.date);
	}

	/** Link an ingredient line in the recipe, then re-read it so the line can be subtracted, keeping the other choices. */
	private linkLine(line: SkippedLine, event: MouseEvent) {
		const link = line.link;
		if (!link || !this.recipe || this.busy || this.terminal) return;
		const wording = ingredientParts(line.text).wording;
		showLinkMenu(this.plugin, event, wording, (note) => {
			if (this.closed || this.busy || this.terminal) return;
			new LinkTextModal(this.plugin, {
				note,
				original: wording,
				originalLabel: 'As written',
				remember: wording,
				source: defaultLinkSource(wording, note, this.plugin.settings.linkText),
				preview: (text, source) => linkedLinePreview(line.text, wordingLink(wording, note, source, text)),
				submit: async (typed, source) => {
					const text = wordingLink(wording, note, source, typed);
					if (this.closed || this.busy || this.terminal || !this.recipe) return;
					try {
						await this.links.linkLine(
							{ path: this.recipe.path, line: link.line, raw: link.raw, text },
							note.path,
						);
						await this.reload(
							`Linked ${wording} to ${note.name} in the recipe${text.text === wording ? '' : `, shown as ${text.text}`}.`,
						);
					} catch (error) {
						await this.reload(error instanceof Error ? error.message : 'Couldn’t link the line.');
					}
				},
			}).open();
		});
	}

	private async reload(notice = '') {
		try {
			const review = await this.read();
			if (this.closed || this.busy || this.terminal) return;
			this.acceptReview(review, false);
			this.notice = notice;
			this.render();
		} catch (error) {
			if (!this.closed)
				this.messageEl.setText(error instanceof Error ? error.message : 'Couldn’t reload the stock.');
		}
	}

	onOpen() {
		this.titleEl.setText(this.oneOff ? 'Log a one-off' : 'Log this cocktail');
		this.modalEl.addClass('cocktail-cabinet-modal');
		this.contentEl.addClass('cocktail-cabinet-form');
		this.contentEl.createEl('p', { text: 'Loading…' });
		void this.load();
	}

	private async load() {
		try {
			const review = await this.read();
			if (this.closed) return;
			this.acceptReview(review, true);
			this.render();
		} catch (error) {
			if (!this.closed)
				this.contentEl.setText(
					error instanceof Error ? error.message : 'Couldn’t open this recipe for logging.',
				);
		}
	}

	private acceptReview(review: LoggingReview, initial: boolean) {
		const old = this.review;
		this.review = review;
		// A choice carries over while its line reads the same, so linking another line keeps it.
		const oldText = new Map(initial ? [] : (old?.lines.counted.map((line) => [line.id, line.text] as const) ?? []));
		if (initial || !old) this.checklist.reset();
		else this.checklist.carryOver(lineTexts(old), lineTexts(review));
		this.selections = new Map(
			review.lines.counted.flatMap((line): [number, LineSelection][] => {
				const previous = oldText.get(line.id) === line.text ? this.selections.get(line.id) : undefined;
				const exists = (path: string | null) =>
					!path || review.sources.some((source) => source.note.path === path);
				if (Array.isArray(previous))
					return [[line.id, previous.map((part) => (exists(part.path) ? part : { ...part, path: null }))]];
				const path =
					previous && (previous === SKIP_LINE || exists(previous)) ? previous : line.initialSelection;
				return path ? [[line.id, path]] : [];
			}),
		);
		const unit = this.plugin.settings.volumeUnit;
		this.amounts = new Map(
			review.lines.counted.flatMap((line): [number, string][] => {
				if (!line.range) return [];
				const previous = oldText.get(line.id) === line.text ? this.amounts.get(line.id) : undefined;
				return [[line.id, previous ?? volumeAmount(line.ml, unit)]];
			}),
		);
		if (initial) this.after.clear();
		for (const id of this.linked) if (!Array.isArray(this.selections.get(id))) this.linked.delete(id);
		for (const path of this.after.keys())
			if (!review.sources.some((source) => source.note.path === path)) this.after.delete(path);
		if (initial || review.daily.duplicate !== old?.daily.duplicate) this.addDaily = !review.daily.duplicate;
	}

	private render() {
		const review = this.review!;
		this.contentEl.empty();
		this.titleEl.setText(
			review.oneOff
				? review.oneOff.name
					? `Log ${review.oneOff.name}`
					: 'Log a one-off'
				: `Log ${review.recipe!.name}`,
		);
		this.messageEl = this.contentEl.createEl('p', {
			cls: 'cocktail-cabinet-log-notice',
			attr: { role: 'status' },
			text: this.notice,
		});
		new Setting(this.contentEl).setName('Servings').addText((input) => {
			input.inputEl.type = 'number';
			input.inputEl.min = '0';
			input.inputEl.step = 'any';
			input.inputEl.setAttribute('aria-label', 'Servings');
			input.setValue(String(this.servings)).onChange((value) => {
				if (this.busy || this.terminal) {
					input.setValue(String(this.servings));
					return;
				}
				this.servings = value.trim() ? Number(value) : NaN;
				this.checklist.setServings(this.servings);
				this.refreshPreview();
			});
		});
		// Every line in recipe order, to tick off while pouring: measured lines with their source, others as text.
		this.checklist.clearRows();
		this.rowNotes.clear();
		this.partSelects.clear();
		const lines = [...review.lines.counted, ...review.lines.skipped].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
		if (lines.length) new Setting(this.contentEl).setName('Ingredients').setHeading();
		for (const line of lines) {
			// One block per ingredient: its row, any split parts, and what's said about its bottle, with a
			// divider only between ingredients.
			const item = this.contentEl.createDiv({ cls: 'cocktail-cabinet-log-item' });
			const row = new Setting(item);
			this.checklist.add(row, line.id ?? 0, line.text, this.servings);
			if (!('ml' in line)) {
				row.setDesc(`Not subtracted: ${line.reason[0]!.toLowerCase()}${line.reason.slice(1)}`);
				if (line.link)
					row.addButton((button) => {
						button.setButtonText('Link…').onClick((event) => this.linkLine(line, event));
						button.buttonEl.setAttribute('aria-label', `Link ${ingredientLabel(line.text)}`);
					});
				continue;
			}
			const choice = this.selections.get(line.id);
			if (choice === SKIP_LINE) row.setDesc('Not taken from your stock.');
			else if (!Array.isArray(choice)) {
				if (line.range) this.addRangeAmount(row, line);
				row.addDropdown((dropdown) => {
					this.addSourceOptions(dropdown, line, choice ?? null);
					dropdown.setValue(choice ?? '');
					dropdown.selectEl.setAttribute('aria-label', ingredientLabel(line.text));
					dropdown.onChange((path) => {
						if (this.busy || this.terminal) {
							dropdown.setValue(choice ?? '');
							return;
						}
						if (path === OTHER) {
							dropdown.setValue(choice ?? '');
							this.pickOther((note) => {
								this.selections.set(line.id, note.path);
								this.render();
							});
							return;
						}
						if (path) this.selections.set(line.id, path);
						else this.selections.delete(line.id);
						this.refreshPreview();
					});
				});
			}
			row.addExtraButton((button) => {
				button
					.setIcon('more-horizontal')
					.setTooltip('More')
					.onClick(() => this.rowMenu(button.extraSettingsEl, line));
				button.extraSettingsEl.setAttribute('aria-label', `More: ${ingredientLabel(line.text)}`);
			});
			if (Array.isArray(choice)) this.renderParts(item, line, choice);
			this.rowNotes.set(line.id, item.createDiv({ cls: 'cocktail-cabinet-log-note' }));
		}
		if (review.recipe) this.recipeText.render(this.contentEl, review.content, review.recipe.path);
		this.previewEl = this.contentEl.createDiv();
		new Setting(this.contentEl).setName('Date').addText((input) => {
			input.inputEl.type = 'date';
			input.inputEl.max = localDate();
			input.inputEl.setAttribute('aria-label', 'Date');
			input.setValue(this.date).onChange((value) => {
				if (this.busy || this.terminal) {
					input.setValue(this.date);
					return;
				}
				void this.changeDate(value);
			});
		});
		this.dailySetting = new Setting(this.contentEl).setName('Add to daily note').addToggle((toggle) =>
			(this.dailyToggle = toggle).setValue(this.addDaily).onChange((value) => {
				if (this.busy || this.terminal) {
					toggle.setValue(this.addDaily);
					return;
				}
				this.addDaily = value;
				this.refreshPreview();
			}),
		);
		const actions = new Setting(this.contentEl)
			.setClass('cocktail-cabinet-submit')
			.addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()));
		const back = this.back,
			oneOff = this.oneOff;
		if (back && oneOff)
			actions.addButton((button) =>
				button.setButtonText('Edit ingredients').onClick(() => {
					if (this.busy || this.terminal) return;
					this.close();
					back(oneOff);
				}),
			);
		actions.addButton((button) => {
			this.applyButton = button
				.setButtonText('Log')
				.setCta()
				.onClick(() => {
					void this.apply();
				});
		});
		this.refreshPreview();
	}

	/** The row's ⋯ menu: split or skip the line, and say a bottle it pours from is empty now. */
	private rowMenu(anchor: HTMLElement, line: CountedLine) {
		if (this.busy || this.terminal) return;
		const review = this.review!;
		const choice = this.selections.get(line.id);
		const paths = Array.isArray(choice) ? choice.map((part) => part.path) : [choice];
		const bottles = [...new Set(paths)].flatMap((path) => {
			const source = review.sources.find((item) => item.note.path === path);
			return source && source.fields[PROP.stockTracking] === 'volume'
				? [{ source, empty: this.after.get(source.note.path) === 'empty' }]
				: [];
		});
		showRowMenu(anchor, {
			skipped: choice === SKIP_LINE,
			split:
				choice === SKIP_LINE || Array.isArray(choice)
					? null
					: () => {
							const [one, two] = splitAmounts(this.lineMl(line), this.plugin.settings.volumeUnit);
							this.selections.set(line.id, [
								{ path: choice ?? null, amount: one },
								{ path: null, amount: two },
							]);
							this.linked.delete(line.id);
							this.render();
						},
			toggleSkip: () => {
				if (choice === SKIP_LINE) {
					const initial = line.initialSelection;
					if (initial && initial !== SKIP_LINE) this.selections.set(line.id, initial);
					else this.selections.delete(line.id);
				} else this.selections.set(line.id, SKIP_LINE);
				this.render();
			},
			bottles,
			ranOut:
				typeof choice === 'string' && choice !== SKIP_LINE && bottles.length === 1
					? () => this.ranOut(line, choice)
					: null,
			set: (path, after) => this.setAfter(path, after),
		});
	}

	private setAfter(path: string, after: StockAfter | undefined) {
		if (this.busy || this.terminal) return;
		if (after === undefined) this.after.delete(path);
		else this.after.set(path, after);
		this.refreshPreview();
	}

	/** A line's pour per serving: what's typed for a range, else what the recipe says. */
	private lineMl(line: CountedLine): number {
		const typed = this.amounts.get(line.id);
		return (typed === undefined ? null : partAmount(typed, this.plugin.settings.volumeUnit)?.ml) ?? line.ml;
	}

	/**
	 * A range line's pour per serving, before its picker: it starts at the midpoint (`1½ oz` for `1–2 oz`),
	 * for you to change to what you pour.
	 */
	private addRangeAmount(row: Setting, line: CountedLine) {
		row.setDesc('A range. Amount per serving:');
		row.addText((input) => {
			const amount = () => this.amounts.get(line.id) ?? '';
			input.setPlaceholder('Amount').setValue(amount());
			input.inputEl.addClass('cocktail-cabinet-log-amount');
			input.inputEl.setAttribute('aria-label', `${ingredientLabel(line.text)}, amount per serving`);
			input.onChange((value) => {
				if (this.busy || this.terminal) {
					input.setValue(amount());
					return;
				}
				this.amounts.set(line.id, value);
				this.refreshPreview();
			});
		});
	}

	private lineById(id: number): CountedLine | undefined {
		return this.review?.lines.counted.find((line) => line.id === id);
	}

	/** The sources offered for a line, the same for a whole line and each part of a split one. */
	private addSourceOptions(dropdown: DropdownComponent, line: CountedLine, selected: string | null) {
		const review = this.review!;
		dropdown.addOption('', 'Select…');
		const grouped = (line.candidateGroups ?? []).flatMap((group) => group.paths);
		const paths = line.candidates.filter((path) => !grouped.includes(path));
		if (selected && !line.candidates.includes(selected) && !line.alternatives.includes(selected))
			paths.push(selected);
		const nameOf = (path: string) => review.sources.find((source) => source.note.path === path)!.note.name;
		for (const path of paths) dropdown.addOption(path, nameOf(path));
		// A type line's subtype bottles fit too; they follow the type's own, under the subtype's name.
		for (const { label, paths: subtypePaths } of line.candidateGroups ?? []) {
			const group = dropdown.selectEl.createEl('optgroup', { attr: { label } });
			for (const path of subtypePaths) group.createEl('option', { value: path, text: nameOf(path) });
		}
		if (line.alternatives.length) {
			// Likely substitutes from a catch-all type, kept apart from what the recipe calls for.
			const group = dropdown.selectEl.createEl('optgroup', {
				attr: { label: line.alternativesLabel ?? 'Other bottles' },
			});
			for (const path of line.alternatives) group.createEl('option', { value: path, text: nameOf(path) });
		}
		dropdown.addOption(OTHER, 'Other bottle…');
	}

	/** Search every bottle and mL-tracked other stock for an exceptional substitute. */
	private pickOther(choose: (note: CabinetNote) => void) {
		const sources = this.review!.sources.filter(
			(source) => source.note.kind === 'bottle' || source.fields[PROP.stockTracking] === 'volume',
		);
		new NotePicker(
			this.app,
			sources.map((source) => source.note),
			(note) => {
				if (this.closed || this.busy || this.terminal) return;
				choose(note);
			},
		).open();
	}

	/**
	 * A line split between sources: a bottle and an amount per part, in place of the picker. Two parts keep
	 * adding up to the line until you've typed in both; a total under them says how they compare.
	 */
	private renderParts(el: HTMLElement, line: CountedLine, parts: LinePart[]) {
		const label = ingredientLabel(line.text);
		const unit = this.plugin.settings.volumeUnit;
		const inputs: TextComponent[] = [];
		const selects: HTMLSelectElement[] = [];
		// Two parts get a link beside their amounts: linked, editing either sets the other to the rest.
		const pair = parts.length === 2;
		const group = el.createDiv({ cls: pair ? 'cocktail-cabinet-log-split' : '' });
		const rowsEl = group.createDiv({ cls: 'cocktail-cabinet-log-split-parts' });
		const total = new Setting(el).setClass('cocktail-cabinet-log-part');
		const showTotal = () => {
			const { text, matches } = splitTotal(this.lineMl(line), parts, unit);
			total.setDesc(`Per serving: ${text}.`);
			total.descEl.toggleClass('cocktail-cabinet-error', !matches);
		};
		parts.forEach((part, index) => {
			const row = new Setting(rowsEl).setClass('cocktail-cabinet-log-part');
			row.addDropdown((dropdown) => {
				this.addSourceOptions(dropdown, line, part.path);
				dropdown.setValue(part.path ?? '');
				dropdown.selectEl.setAttribute('aria-label', `${label}, part ${index + 1}`);
				selects.push(dropdown.selectEl);
				dropdown.onChange((path) => {
					if (this.busy || this.terminal) {
						dropdown.setValue(part.path ?? '');
						return;
					}
					if (path === OTHER) {
						dropdown.setValue(part.path ?? '');
						this.pickOther((note) => {
							part.path = note.path;
							this.render();
						});
						return;
					}
					part.path = path || null;
					this.render();
				});
			});
			row.addText((input) => {
				inputs.push(input);
				input.setPlaceholder('Amount').setValue(part.amount);
				input.inputEl.setAttribute('aria-label', `${label}, part ${index + 1} amount`);
				input.onChange((value) => {
					if (this.busy || this.terminal) {
						input.setValue(part.amount);
						return;
					}
					part.amount = value;
					const follow = followingAmount(this.lineMl(line), parts, index, unit, this.linked.has(line.id));
					if (follow !== null) {
						parts[1 - index]!.amount = follow;
						inputs[1 - index]?.setValue(follow);
					}
					showTotal();
					this.refreshPreview();
				});
			});
			if (part.path && this.after.get(part.path) === 'empty')
				row.controlEl.createSpan({ text: 'Empty now', cls: 'cocktail-cabinet-log-tag' });
			if (parts.length > 1)
				row.addExtraButton((button) =>
					button
						.setIcon('x')
						.setTooltip('Remove')
						.onClick(() => {
							if (this.busy || this.terminal) return;
							parts.splice(index, 1);
							this.render();
						}),
				);
		});
		if (pair) {
			const linked = this.linked.has(line.id);
			const link = new ExtraButtonComponent(group.createDiv({ cls: 'cocktail-cabinet-log-link-toggle' }));
			const tip = linked
				? 'Amounts linked: they add up to the line. Select to unlink.'
				: 'Amounts not linked. Select to link them so they add up to the line.';
			link.setIcon(linked ? 'link' : 'unlink')
				.setTooltip(tip)
				.onClick(() => {
					if (this.busy || this.terminal) return;
					if (linked) this.linked.delete(line.id);
					else {
						this.linked.add(line.id);
						const amounts = relinkedAmounts(this.lineMl(line), parts, unit);
						if (amounts) [parts[0]!.amount, parts[1]!.amount] = amounts;
					}
					this.render();
				});
			link.extraSettingsEl.setAttribute('aria-label', tip);
			link.extraSettingsEl.setAttribute('aria-pressed', String(linked));
			link.extraSettingsEl.toggleClass('is-active', linked);
		}
		showTotal();
		total
			.addButton((button) =>
				button.setButtonText('Use one bottle').onClick(() => {
					if (this.busy || this.terminal) return;
					const path = parts.find((part) => part.path)?.path;
					if (path) this.selections.set(line.id, path);
					else this.selections.delete(line.id);
					this.render();
				}),
			)
			.addButton((button) =>
				button.setButtonText('Add bottle').onClick(() => {
					if (this.busy || this.terminal) return;
					parts.push({ path: null, amount: '' });
					this.linked.delete(line.id);
					this.render();
				}),
			);
		this.partSelects.set(line.id, selects);
	}

	/** **It ran out partway, so I topped up…**: the bottle is empty now, and a second part takes the rest. */
	private ranOut(line: CountedLine, path: string) {
		if (this.busy || this.terminal) return;
		const source = this.review?.sources.find((item) => item.note.path === path);
		if (!source) return;
		this.after.set(path, 'empty');
		this.selections.set(
			line.id,
			ranOutParts(path, this.lineMl(line), openNowMl(source), this.servings, this.plugin.settings.volumeUnit),
		);
		// You filled the jigger to the line, so the parts stay tied to it.
		this.linked.add(line.id);
		this.render();
		const topper = this.partSelects.get(line.id)?.[1];
		if (!topper) return;
		topper.focus();
		try {
			topper.showPicker();
		} catch {
			// Not every platform opens a picker from code; focus is enough.
		}
	}

	/** Re-read the daily note for another day; an empty or future date is kept as typed and blocks logging. */
	private async changeDate(value: string) {
		this.date = value;
		const request = ++this.dateRequest;
		const review = this.review;
		if (!review) return;
		const daily = await this.logger.daily.preview(review.recipe ?? null, value);
		if (this.closed || this.busy || this.terminal || request !== this.dateRequest || !this.review) return;
		const duplicateChanged = daily.duplicate !== this.review.daily.duplicate;
		this.review = { ...this.review, daily };
		if (duplicateChanged) {
			this.addDaily = !daily.duplicate;
			this.dailyToggle?.setValue(this.addDaily);
		}
		this.refreshPreview();
	}

	private dateInvalid(): boolean {
		return !/^\d{4}-\d{2}-\d{2}$/.test(this.date) || this.date > localDate();
	}

	private refreshPreview() {
		if (!this.previewEl || !this.review) return;
		const review = this.review;
		const plan = planLogging(
			review.lines,
			review.sources,
			this.selections,
			this.servings,
			this.plugin.settings.volumeUnit,
			this.after,
			this.amounts,
		);
		this.previewEl.empty();
		const estimate = this.estimateLine();
		if (estimate) this.previewEl.createEl('p', { text: estimate, cls: 'setting-item-description' });
		if (plan.changes.length) {
			new Setting(this.previewEl).setName('Stock').setHeading();
			const table = this.previewEl.createEl('table', { cls: 'cocktail-cabinet-log-preview' });
			const head = table.createEl('thead').createEl('tr');
			for (const text of ['', 'Used', 'Left']) head.createEl('th', { text });
			const body = table.createEl('tbody');
			for (const change of plan.changes) {
				const row = body.createEl('tr');
				row.createEl('td', { text: change.source.note.name });
				row.createEl('td', {
					text: `${formatMl(change.consumedMl)} mL${change.finished ? ', all that was left' : ''}`,
				});
				const unopened = change.updates[PROP.unopened] ?? change.source.fields[PROP.unopened];
				const volume = change.source.fields[PROP.volume];
				const after =
					change.source.note.kind === 'bottle'
						? `${bottleStockText(change.updates[PROP.open]!, typeof unopened === 'number' ? unopened : 0, typeof volume === 'number' ? volume : null)}${change.opened ? ` · opens ${change.opened}` : ''}`
						: `${formatMl(change.updates[PROP.remaining]!)} mL`;
				row.createEl('td', { text: change.finished && after === 'None' ? 'Empty' : after });
			}
		}
		// A short bottle asks on its row how much is left, so its error isn't repeated here.
		const asked = new Set(plan.blocked.filter((item) => item.short).map((item) => item.error));
		const other = plan.errors.filter((error) => !asked.has(error));
		if (other.length) {
			const errors = this.previewEl.createDiv({ cls: 'cocktail-cabinet-error', attr: { role: 'alert' } });
			for (const error of other) errors.createEl('p', { text: ingredientLabel(error) });
		}
		this.renderRowNotes(plan);
		// Lines read as not subtracted say so in Ingredients; this lists only what a choice leaves out.
		const chosen = plan.skipped.filter((line) => line.id === undefined);
		if (chosen.length) {
			new Setting(this.previewEl).setName('Not subtracted').setHeading();
			const list = this.previewEl.createEl('ul', { cls: 'cocktail-cabinet-log-skipped' });
			for (const line of chosen) list.createEl('li', { text: `${ingredientLabel(line.text)}: ${line.reason}` });
		}
		if (this.dailySetting) {
			const valid = Number.isFinite(this.servings) && this.servings > 0;
			const desc =
				review.daily.error ??
				[
					valid
						? review.oneOff
							? oneOffDailyText(review.oneOff, this.servings, this.dailyAlcohol()?.text)
							: dailyLogText(review.recipe!, this.servings, this.dailyAlcohol()?.text)
						: '',
					review.daily.duplicate ? `Already in the note for ${review.daily.date}.` : '',
				]
					.filter(Boolean)
					.join(' ');
			this.dailySetting.setDesc(desc);
			this.dailySetting.descEl.toggleClass('cocktail-cabinet-error', !!review.daily.error && this.addDaily);
		}
		this.applyButton?.setDisabled(
			this.busy ||
				this.terminal ||
				this.dateInvalid() ||
				plan.errors.length > 0 ||
				plan.unselected > 0 ||
				(this.addDaily && !!review.daily.error) ||
				(!this.addDaily && !plan.changes.length),
		);
	}

	private async apply() {
		if (this.busy || this.terminal || !this.review) return;
		const review = this.review;
		const plan = planLogging(
			review.lines,
			review.sources,
			this.selections,
			this.servings,
			this.plugin.settings.volumeUnit,
			this.after,
			this.amounts,
		);
		if (plan.errors.length || plan.unselected || this.dateInvalid() || (this.addDaily && review.daily.error))
			return;
		this.busy = true;
		this.refreshPreview();
		try {
			const result = await this.logger.apply(review, plan, this.addDaily, this.dailyAlcohol());
			if (result.status === 'applied') {
				this.terminal = true;
				if (result.undoable) undoNotice(this.app, this.logger.undo, result.notice);
				else new Notice(result.notice);
				this.close();
			} else {
				this.acceptReview(result.review, false);
				this.notice = result.notice;
				if (!this.closed) this.render();
			}
		} catch (error) {
			if (error instanceof LoggingWriteError) this.terminal = true;
			this.notice = error instanceof Error ? error.message : 'Couldn’t log the cocktail.';
			if (!this.closed) this.messageEl.setText(this.notice);
			else new Notice(this.notice, 0);
		} finally {
			this.busy = false;
			if (!this.closed) this.refreshPreview();
		}
	}

	/** The alcohol estimate line for the bottles selected; empty without an estimate. */
	private estimateLine(): string {
		const estimate = this.estimate();
		return estimate ? estimateText(estimate, this.servings, this.plugin.settings.drinkUnit) : '';
	}

	/** What the log adds to the daily note's alcohol, when that's turned on and there's an estimate. */
	private dailyAlcohol(): DailyAlcohol | undefined {
		if (!this.plugin.settings.dailyAlcohol) return undefined;
		const estimate = this.estimate();
		if (!estimate) return undefined;
		const text = drinksText(estimate, this.servings, this.plugin.settings.drinkUnit);
		return text ? { ml: estimate.alcoholMl * this.servings, text } : undefined;
	}

	/** The alcohol estimate for the bottles selected: each counted line's link becomes the chosen source. */
	private estimate(): Estimate | null {
		const review = this.review;
		if (!review) return null;
		try {
			const unit = this.plugin.settings.volumeUnit;
			const lines = ingredientLines(review.content).flatMap(({ line, text }) => {
				const choice = this.selections.get(line);
				if (!choice || choice === SKIP_LINE || !review.lines.counted.some((counted) => counted.id === line))
					return [text];
				const link = (path: string) => `[[${path.replace(/\.md$/, '')}]]`;
				if (!Array.isArray(choice)) {
					// A range counts as the amount you pour once you change it from the midpoint.
					const counted = review.lines.counted.find((item) => item.id === line);
					const ml = counted?.range ? this.lineMl(counted) : null;
					if (counted && ml !== null && Math.abs(ml - counted.ml) > 1e-6)
						return [`${volumeAmount(ml, unit)} ${link(choice)}`];
					return [text.replace(/\[\[[^\]]+\]\]/, link(choice))];
				}
				// A split line counts each part by its amount, from its own bottle.
				const parts = choice.flatMap((part) => {
					const amount = partAmount(part.amount, unit);
					return part.path && amount ? [`${volumeAmount(amount.ml, unit)} ${link(part.path)}`] : [];
				});
				return parts.length ? parts : [text];
			});
			const source = review.recipe?.path ?? review.oneOff?.riffOn?.path ?? '';
			const file = review.recipe ? this.app.vault.getFileByPath(review.recipe.path) : null;
			const properties: Record<string, unknown> =
				(file && this.app.metadataCache.getFileCache(file)?.frontmatter) || {};
			return this.plugin.recipes.estimateLines(
				source,
				lines,
				readRecipeSections(review.content).method,
				properties[DILUTION_PROP],
			);
		} catch {
			return null;
		}
	}

	/**
	 * Under the first row pouring from each bottle: what you said about it, the question when the record says
	 * it's short, or the offer to finish it when the pour leaves only a little.
	 */
	private renderRowNotes(plan: ReturnType<typeof planLogging>) {
		const review = this.review!;
		for (const el of this.rowNotes.values()) el.empty();
		const placed = new Set<string>();
		for (const [id, el] of [...this.rowNotes].sort(([a], [b]) => a - b)) {
			const choice = this.selections.get(id);
			const paths = Array.isArray(choice) ? choice.map((part) => part.path) : [choice];
			for (const path of paths) {
				if (!path || path === SKIP_LINE || placed.has(path)) continue;
				const source = review.sources.find((item) => item.note.path === path);
				if (!source || source.fields[PROP.stockTracking] !== 'volume') continue;
				const after = this.after.get(path);
				const change = plan.changes.find((item) => item.source.note.path === path);
				const short = plan.blocked.find((item) => item.path === path && item.short);
				const left = change ? nearlyEmpty(change) : null;
				const now: BottleNow | null =
					after !== undefined
						? { kind: 'told', source, after }
						: short
							? { kind: 'short', source, neededMl: short.neededMl }
							: left !== null
								? { kind: 'nearly', source, leftMl: left }
								: null;
				if (!now) continue;
				placed.add(path);
				renderBottleNow(
					el,
					now,
					(target, value) => this.setAfter(target, value),
					choice === path ? () => this.ranOut(this.lineById(id)!, path) : undefined,
				);
			}
		}
	}

	onClose() {
		this.closed = true;
		this.recipeText.unload();
		this.contentEl.empty();
	}
}
