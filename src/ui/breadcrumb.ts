import { Keymap, MarkdownView, Menu, Platform, TFile, debounce, setIcon } from 'obsidian';
import { breadcrumb, childrenOf } from '../core/breadcrumb';
import type { Breadcrumb } from '../core/breadcrumb';
import type { CabinetNote } from '../core/schema';
import type CocktailCabinetPlugin from '../main';
import { readStaples } from '../vault/hierarchy-store';
import { revealInHierarchy } from './hierarchy-view';
import { HOVER_SOURCE } from './view-leaves';

/** Redraws breadcrumbs after a change to the setting. */
export interface Breadcrumbs {
	refresh(): void;
}

const CLASS = 'cocktail-cabinet-breadcrumb';

/**
 * Where the breadcrumb goes in a note view. On desktop, one bar above the scrolling area, so it stays in
 * view. On mobile that spot is under the status bar and Obsidian's floating header, so it goes inside the
 * note instead, above the title, once in the editing view and once in the reading view (each keeps its
 * own header), and scrolls with the note.
 */
function containers(view: MarkdownView): HTMLElement[] {
	if (!Platform.isMobile) return [view.contentEl];
	return [
		view.contentEl.querySelector<HTMLElement>('.markdown-source-view .cm-sizer'),
		view.contentEl.querySelector<HTMLElement>('.markdown-reading-view .mod-header'),
	].filter((el): el is HTMLElement => el !== null);
}

/**
 * Draws a breadcrumb on each open ingredient note, in reading and editing views alike: the notes above
 * it, each a link, with a ▾ listing what sits directly under each, and a button revealing the note in
 * the hierarchy pane. Nothing is written into the note. See docs/hierarchy-view.md#the-breadcrumb.
 */
export function registerBreadcrumbs(plugin: CocktailCabinetPlugin): Breadcrumbs {
	const { app } = plugin;
	// The cabinet's notes, read once and kept until a cabinet note changes.
	let cached: { notes: CabinetNote[]; staples: Set<string> } | undefined;
	const cabinet = () => {
		if (!cached) {
			const notes = plugin.store.notes();
			cached = { notes, staples: readStaples(app, notes) };
		}
		return cached;
	};
	const drawn = new Map<MarkdownView, { key: string; els: HTMLElement[] }>();

	const sync = (view: MarkdownView) => {
		const file = view.file;
		let crumb: Breadcrumb | null = null;
		let parentsOf: Set<string> = new Set();
		if (plugin.settings.showBreadcrumbs && file?.path.startsWith(`${plugin.store.root}/`)) {
			const { notes, staples } = cabinet();
			crumb = breadcrumb(notes, file.path, staples);
			if (crumb) {
				const shown = new Set(crumb.trails.flat().map((note) => note.path));
				parentsOf = new Set([...shown].filter((path) => childrenOf(notes, path, staples).length));
			}
		}
		// Redraw only when what it shows or where it goes changes, so typing in the note doesn't rebuild it.
		// The reading view's header appears once that view first renders, adding a place to draw.
		const places = crumb ? containers(view) : [];
		const key = crumb
			? JSON.stringify([
					places.length,
					file?.path,
					crumb.trails.map((trail) => trail.map((note) => [note.path, note.name])),
					crumb.more,
					crumb.notClassified,
					[...parentsOf],
				])
			: '';
		const current = drawn.get(view);
		// Obsidian moves the title and properties between the editing and reading views, so a breadcrumb
		// that's no longer first in its place is drawn again above them.
		if (current?.key === key && current.els.every((el) => el.parentElement?.firstElementChild === el)) return;
		current?.els.forEach((el) => el.remove());
		drawn.delete(view);
		if (!crumb || !file || !places.length) return;
		const els = places.map((place) => {
			const el = createDiv({ cls: Platform.isMobile ? `${CLASS} mod-in-note` : CLASS });
			place.prepend(el);
			render(view, el, file.path, crumb, parentsOf);
			return el;
		});
		drawn.set(view, { key, els });
	};

	const render = (
		view: MarkdownView,
		el: HTMLElement,
		path: string,
		crumb: Breadcrumb,
		parentsOf: ReadonlySet<string>,
	) => {
		const trails = el.createDiv({ cls: `${CLASS}-trails` });
		for (const trail of crumb.trails) {
			const line = trails.createDiv({ cls: `${CLASS}-trail` });
			if (crumb.notClassified) {
				line.createSpan({ cls: `${CLASS}-muted`, text: 'Not classified' });
				line.createSpan({ cls: `${CLASS}-separator`, text: '›', attr: { 'aria-hidden': 'true' } });
			}
			trail.forEach((note, index) => {
				if (index) line.createSpan({ cls: `${CLASS}-separator`, text: '›', attr: { 'aria-hidden': 'true' } });
				const segment = line.createSpan({ cls: `${CLASS}-segment` });
				if (note.path === path) segment.createSpan({ cls: `${CLASS}-current`, text: note.name });
				else link(view, segment, note);
				if (parentsOf.has(note.path)) childMenuButton(view, segment, note);
			});
		}
		if (crumb.more) trails.createDiv({ cls: `${CLASS}-muted`, text: `and ${crumb.more} more` });
		const reveal = el.createEl('button', {
			cls: `clickable-icon ${CLASS}-reveal`,
			attr: { 'aria-label': 'Reveal in ingredient hierarchy' },
		});
		setIcon(reveal, 'network');
		reveal.addEventListener('click', () => void revealInHierarchy(plugin, path));
	};

	const open = (view: MarkdownView, path: string, event: MouseEvent | KeyboardEvent) =>
		void app.workspace.openLinkText(path, view.file?.path ?? '', Keymap.isModEvent(event));

	const link = (view: MarkdownView, el: HTMLElement, note: CabinetNote) => {
		const anchor = el.createEl('a', { cls: 'internal-link', text: note.name, href: note.path });
		anchor.addEventListener('click', (event) => {
			event.preventDefault();
			open(view, note.path, event);
		});
		anchor.addEventListener('auxclick', (event) => {
			if (event.button !== 1) return;
			event.preventDefault();
			void app.workspace.openLinkText(note.path, '', 'tab');
		});
		anchor.addEventListener('mouseover', (event) => {
			app.workspace.trigger('hover-link', {
				event,
				source: HOVER_SOURCE,
				hoverParent: view,
				targetEl: anchor,
				linktext: note.path,
				sourcePath: view.file?.path ?? '',
			});
		});
	};

	const childMenuButton = (view: MarkdownView, el: HTMLElement, note: CabinetNote) => {
		const button = el.createEl('button', {
			cls: `clickable-icon ${CLASS}-children`,
			attr: { 'aria-label': `Notes under ${note.name}` },
		});
		setIcon(button, 'chevron-down');
		button.addEventListener('click', (event) => {
			// The click would otherwise reach the document and close the menu it opened.
			event.preventDefault();
			event.stopPropagation();
			const { notes, staples } = cabinet();
			const menu = new Menu();
			for (const child of childrenOf(notes, note.path, staples))
				menu.addItem((item) => item.setTitle(child.name).onClick((choice) => open(view, child.path, choice)));
			const rect = button.getBoundingClientRect();
			menu.showAtPosition({ x: rect.left, y: rect.bottom }, button.doc);
		});
	};

	const refreshAll = () => {
		const open = new Set<MarkdownView>();
		app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.view instanceof MarkdownView) {
				open.add(leaf.view);
				sync(leaf.view);
			}
		});
		for (const [view, { els }] of drawn)
			if (!open.has(view)) {
				els.forEach((el) => el.remove());
				drawn.delete(view);
			}
	};
	const changed = debounce(
		() => {
			cached = undefined;
			refreshAll();
		},
		500,
		true,
	);

	app.workspace.onLayoutReady(refreshAll);
	plugin.registerEvent(app.workspace.on('layout-change', refreshAll));
	plugin.registerEvent(app.workspace.on('file-open', refreshAll));
	plugin.registerEvent(
		app.metadataCache.on('changed', (file) => {
			if (file.path.startsWith(`${plugin.store.root}/`)) changed();
		}),
	);
	plugin.registerEvent(app.vault.on('rename', (file) => file instanceof TFile && changed()));
	plugin.registerEvent(app.vault.on('delete', (file) => file instanceof TFile && changed()));
	plugin.register(() => {
		for (const { els } of drawn.values()) els.forEach((el) => el.remove());
		drawn.clear();
	});
	return {
		refresh: () => {
			cached = undefined;
			refreshAll();
		},
	};
}
