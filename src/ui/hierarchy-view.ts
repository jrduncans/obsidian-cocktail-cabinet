import { DropdownComponent, ExtraButtonComponent, ItemView, Menu, SearchComponent, debounce, setIcon } from 'obsidian';
import type { ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { buildHierarchy, filterHierarchy, hasRow, pathTo, SHOW } from '../core/hierarchy';
import type { HierarchyRow, ShowFilter } from '../core/hierarchy';
import type CocktailCabinetPlugin from '../main';
import { readHierarchy } from '../vault/hierarchy-store';
import { openView, toolbarItem, viewLink } from './view-leaves';

export const HIERARCHY_VIEW = 'cocktail-cabinet-hierarchy';

interface HierarchyState {
	expanded?: string[];
}

/**
 * The ingredient hierarchy as a tree in a main-area tab: categories, families, types, subtypes, and stock,
 * with counts, a Show filter, and a text filter. Rows open as the file explorer's do; names open the note
 * beside the view. See docs/hierarchy-view.md.
 */
export class HierarchyView extends ItemView {
	private rows: HierarchyRow[] = [];
	private error = '';
	/** Open rows, saved in the view's state. Undefined until the first tree, which opens the top level. */
	private expanded?: Set<string>;
	private text = '';
	/** While filtering by text: the rows open, starting from the matches' parents. Not saved. */
	private filterOpen = new Set<string>();
	private treeEl?: HTMLElement;
	private showControl?: DropdownComponent;
	private search?: SearchComponent;
	/** The row **Reveal in ingredient hierarchy** last showed, highlighted until another is revealed. */
	private revealed?: string;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: CocktailCabinetPlugin,
	) {
		super(leaf);
	}

	getViewType() {
		return HIERARCHY_VIEW;
	}
	getDisplayText() {
		return 'Ingredient hierarchy';
	}
	getIcon() {
		return 'network';
	}

	getState(): Record<string, unknown> {
		return { ...super.getState(), ...(this.expanded ? { expanded: [...this.expanded] } : {}) };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const saved = (state ?? {}) as HierarchyState;
		if (Array.isArray(saved.expanded))
			this.expanded = new Set(saved.expanded.filter((key): key is string => typeof key === 'string'));
		await super.setState(state, result);
		this.renderTree();
	}

	async onOpen() {
		this.contentEl.addClass('cocktail-cabinet-pane', 'cocktail-cabinet-hierarchy');
		this.renderToolbar(this.contentEl);
		this.treeEl = this.contentEl.createDiv({ cls: 'cocktail-cabinet-tree' });
		const refresh = debounce(() => this.refresh(), 1000, true);
		this.registerEvent(
			this.app.metadataCache.on('changed', (file) => {
				if (file.path.startsWith(`${this.plugin.store.root}/`)) refresh();
			}),
		);
		this.registerEvent(this.app.vault.on('rename', () => refresh()));
		this.registerEvent(this.app.vault.on('delete', () => refresh()));
		this.refresh();
	}

	private refresh() {
		try {
			const thresholds = { percent: this.plugin.settings.lowStockPercent, ml: this.plugin.settings.lowStockMl };
			this.rows = buildHierarchy(readHierarchy(this.app, this.plugin.store, thresholds));
			this.error = '';
			if (!this.expanded) this.expanded = new Set(this.rows.map((row) => row.key));
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Couldn’t read the cabinet.';
		}
		this.renderTree();
	}

	private renderToolbar(el: HTMLElement) {
		const bar = el.createDiv({ cls: 'cocktail-cabinet-pane-toolbar' });
		const show = (this.showControl = new DropdownComponent(toolbarItem(bar, 'Show')));
		for (const [value, label] of Object.entries(SHOW)) show.addOption(value, label);
		show.setValue(this.plugin.settings.hierarchyShow).onChange(async (value) => {
			this.plugin.settings.hierarchyShow = value as ShowFilter;
			// Other rows match now: open the new matches' parents, as a new search does.
			this.filterOpen = new Set();
			this.renderTree(true);
			await this.plugin.saveSettings();
		});
		this.search = new SearchComponent(bar).setPlaceholder('Filter').onChange((value) => {
			const before = this.text.trim();
			this.text = value;
			// A new search opens the matches' parents afresh; rows opened while searching aren't kept.
			if (value.trim() !== before) this.filterOpen = new Set();
			this.renderTree(value.trim() !== before);
		});
		new ExtraButtonComponent(bar)
			.setIcon('refresh-cw')
			.setTooltip('Refresh')
			.onClick(() => this.refresh());
	}

	/**
	 * Show the note's row: clear a filter that hides it (the text first, then Show), open its parents,
	 * scroll it into view, and highlight it. Stock under several types is shown under the first.
	 * False when the note isn't in the tree, such as a kitchen staple.
	 */
	async reveal(path: string): Promise<boolean> {
		const trail = pathTo(this.rows, path);
		if (!trail) return false;
		const target = trail[trail.length - 1]!;
		const shown = () =>
			hasRow(
				filterHierarchy(this.rows, { show: this.plugin.settings.hierarchyShow, text: this.text }).rows,
				target.key,
			);
		if (!shown() && this.text.trim()) {
			this.text = '';
			this.search?.setValue('');
			this.filterOpen = new Set();
		}
		if (!shown()) {
			this.plugin.settings.hierarchyShow = 'all';
			this.showControl?.setValue('all');
			await this.plugin.saveSettings();
		}
		this.setOpen(
			trail.slice(0, -1).map((row) => row.key),
			true,
		);
		this.revealed = target.key;
		this.renderTree();
		const row = this.treeEl?.querySelector<HTMLElement>(`[data-key="${CSS.escape(target.key)}"]`);
		row?.scrollIntoView({ block: 'center' });
		return true;
	}

	private isOpen(key: string): boolean {
		return this.text.trim() ? this.filterOpen.has(key) : (this.expanded?.has(key) ?? false);
	}

	private setOpen(keys: readonly string[], open: boolean) {
		const set = this.text.trim() ? this.filterOpen : (this.expanded ??= new Set());
		for (const key of keys) {
			if (open) set.add(key);
			else set.delete(key);
		}
		if (!this.text.trim()) this.app.workspace.requestSaveLayout();
	}

	/** `newSearch`: open the parents of the text's matches, as a new search does. */
	private renderTree(newSearch = false) {
		const el = this.treeEl;
		if (!el) return;
		el.empty();
		if (this.error) {
			el.createEl('p', { cls: 'cocktail-cabinet-error', text: this.error });
			return;
		}
		const { rows, expand, matches } = filterHierarchy(this.rows, {
			show: this.plugin.settings.hierarchyShow,
			text: this.text,
		});
		if (newSearch) for (const key of expand) this.filterOpen.add(key);
		if (!rows.length) {
			el.createEl('p', {
				cls: 'cocktail-cabinet-pane-caveats',
				text: this.rows.length ? 'Nothing matches.' : 'No ingredient notes yet.',
			});
			return;
		}
		for (const row of rows) this.renderRow(el, row, matches);
	}

	private renderRow(parent: HTMLElement, row: HierarchyRow, matches: ReadonlySet<string>) {
		const item = parent.createDiv({ cls: 'tree-item' });
		const self = item.createDiv({ cls: 'tree-item-self is-clickable', attr: { 'data-key': row.key } });
		if (row.key === this.revealed) self.addClass('is-active');
		const children = item.createDiv({ cls: 'tree-item-children' });
		const hasChildren = row.children.length > 0;
		const fill = () => {
			if (!children.childElementCount) for (const child of row.children) this.renderRow(children, child, matches);
		};
		const show = (open: boolean) => {
			item.toggleClass('is-collapsed', !open);
			icon?.toggleClass('is-collapsed', !open);
			self.setAttr('aria-expanded', String(open));
			children.toggle(open);
			if (open) fill();
		};

		let icon: HTMLElement | undefined;
		if (hasChildren) {
			self.addClass('mod-collapsible');
			icon = self.createDiv({ cls: 'tree-item-icon collapse-icon' });
			setIcon(icon, 'right-triangle');
		}
		const inner = self.createDiv({ cls: 'tree-item-inner cocktail-cabinet-tree-name' });
		if (matches.has(row.key)) inner.addClass('is-match');
		if (row.path) viewLink(this, inner, row.path, row.name);
		else inner.createSpan({ cls: 'cocktail-cabinet-tree-group', text: row.name });
		const marker = (text: string) => inner.createSpan({ cls: 'cocktail-cabinet-tree-marker', text });
		if (row.subtype) marker('subtype');
		if (row.catchAll) marker('catch-all');
		if (row.alsoProvides.length) marker(`also provides ${row.alsoProvides.join(', ')}`);
		self.createDiv({ cls: 'cocktail-cabinet-tree-summary', text: row.summary });

		if (hasChildren) {
			show(this.isOpen(row.key));
			self.addEventListener('click', (event) => {
				if ((event.target as HTMLElement).closest('a')) return;
				const open = !this.isOpen(row.key);
				this.setOpen([row.key], open);
				show(open);
			});
		} else children.hide();
		self.addEventListener('contextmenu', (event) => {
			if ((event.target as HTMLElement).closest('a') || !hasChildren) return;
			event.preventDefault();
			const keys = subtreeKeys(row);
			new Menu()
				.addItem((menuItem) =>
					menuItem
						.setTitle('Expand all')
						.setIcon('chevrons-up-down')
						.onClick(() => {
							this.setOpen(keys, true);
							this.renderTree();
						}),
				)
				.addItem((menuItem) =>
					menuItem
						.setTitle('Collapse all')
						.setIcon('chevrons-down-up')
						.onClick(() => {
							this.setOpen(keys, false);
							this.renderTree();
						}),
				)
				.showAtMouseEvent(event);
		});
	}
}

/** The row and every row under it that has rows of its own. */
function subtreeKeys(row: HierarchyRow): string[] {
	if (!row.children.length) return [];
	return [row.key, ...row.children.flatMap(subtreeKeys)];
}

/** Open the pane as a main-area tab, reusing one already open. */
export async function openHierarchy(plugin: CocktailCabinetPlugin): Promise<void> {
	await openView(plugin, HIERARCHY_VIEW);
}

/** Open the pane and show a note's row; false when the note isn't in the tree, such as a kitchen staple. */
export async function revealInHierarchy(plugin: CocktailCabinetPlugin, path: string): Promise<boolean> {
	const leaf = await openView(plugin, HIERARCHY_VIEW);
	return leaf.view instanceof HierarchyView ? leaf.view.reveal(path) : false;
}
