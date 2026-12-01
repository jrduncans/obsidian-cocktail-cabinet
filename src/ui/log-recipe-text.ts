import { Component, MarkdownRenderer, Setting } from 'obsidian';
import type { App, HoverParent, HoverPopover } from 'obsidian';
import { readRecipeSections } from '../core/recipe-sections';
import { LOG_HOVER_SOURCE } from './view-leaves';

/**
 * The recipe's Method, and its Description folded away, on the log review: with the ingredient ticks the
 * form stays up while the drink is made, so the steps need to be on it. Rendered as Markdown, as in the note.
 * A note link previews on click instead of opening, since a note opened behind the form would stay hidden.
 */
export class LogRecipeText implements HoverParent {
	private component?: Component;
	/** Whether Description is unfolded, kept when the review is drawn again. */
	private descriptionOpen = false;
	private popover: HoverPopover | null = null;

	constructor(private app: App) {}

	/** Page Preview hands over its popover for a link here; it's lifted above the form, since popovers sit below modals. */
	get hoverPopover(): HoverPopover | null {
		return this.popover;
	}

	set hoverPopover(popover: HoverPopover | null) {
		this.popover = popover;
		popover?.hoverEl.addClass('cocktail-cabinet-over-modal');
	}

	/** Draw both sections into `el`, replacing what an earlier draw rendered. Empty sections are left out. */
	render(el: HTMLElement, content: string, sourcePath: string) {
		this.unload();
		const component = (this.component = new Component());
		component.load();
		const { method, description } = readRecipeSections(content);
		const markdown = (text: string, parent: HTMLElement) => {
			const body = parent.createDiv({ cls: 'cocktail-cabinet-log-text markdown-rendered' });
			void MarkdownRenderer.render(this.app, text, body, sourcePath, component);
			component.registerDomEvent(body, 'click', (event) => this.preview(event, body, sourcePath));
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

	private preview(event: MouseEvent, body: HTMLElement, sourcePath: string) {
		const target = event.target;
		const link = target instanceof Node && target.instanceOf(Element) ? target.closest('a.internal-link') : null;
		if (!link?.instanceOf(HTMLElement) || !body.contains(link)) return;
		event.preventDefault();
		const linktext = link.dataset.href ?? link.getAttribute('href');
		if (!linktext) return;
		this.app.workspace.trigger('hover-link', {
			event,
			source: LOG_HOVER_SOURCE,
			hoverParent: this,
			targetEl: link,
			linktext,
			sourcePath,
		});
	}

	unload() {
		this.popover?.unload();
		this.popover = null;
		this.component?.unload();
		this.component = undefined;
	}
}
