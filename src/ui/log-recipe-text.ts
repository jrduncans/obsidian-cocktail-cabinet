import { Component, MarkdownRenderer, Setting } from 'obsidian';
import type { App } from 'obsidian';
import { readRecipeSections } from '../core/recipe-sections';

/**
 * The recipe's Method, and its Description folded away, on the log review: with the ingredient ticks the
 * form stays up while the drink is made, so the steps need to be on it. Rendered as Markdown, as in the note.
 */
export class LogRecipeText {
	private component?: Component;
	/** Whether Description is unfolded, kept when the review is drawn again. */
	private descriptionOpen = false;

	constructor(private app: App) {}

	/** Draw both sections into `el`, replacing what an earlier draw rendered. Empty sections are left out. */
	render(el: HTMLElement, content: string, sourcePath: string) {
		this.unload();
		const component = (this.component = new Component());
		component.load();
		const { method, description } = readRecipeSections(content);
		const markdown = (text: string, parent: HTMLElement) => {
			const body = parent.createDiv({ cls: 'cocktail-cabinet-log-text' });
			void MarkdownRenderer.render(this.app, text, body, sourcePath, component);
		};
		if (method) {
			new Setting(el).setName('Method').setHeading();
			markdown(method, el);
		}
		if (description) {
			const fold = el.createEl('details', { cls: 'cocktail-cabinet-fold' });
			fold.open = this.descriptionOpen;
			fold.addEventListener('toggle', () => {
				this.descriptionOpen = fold.open;
			});
			fold.createEl('summary', { text: 'Description' });
			markdown(description, fold);
		}
	}

	unload() {
		this.component?.unload();
		this.component = undefined;
	}
}
