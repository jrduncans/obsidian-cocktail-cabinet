import { TFile } from 'obsidian';
import type { App } from 'obsidian';
import { stockLevel } from '../core/availability';
import type { HierarchyInput, StockInfo } from '../core/hierarchy';
import { ingredientLinkTargets } from '../core/ingredient-links';
import { stockSnapshot } from '../core/logging-stock';
import type { RestockThresholds } from '../core/restock';
import { PROP } from '../core/schema';
import type { CabinetNote } from '../core/schema';
import { KITCHEN_STAPLE_FORM } from '../core/stock';
import { describeStock, readStockState } from '../core/stock-edit';
import type { CabinetStore } from './cabinet-store';

/**
 * What the hierarchy pane needs, from the metadata cache without reading files: the cabinet's notes, each
 * stock note's amount and whether it's in stock, and each recipe's Ingredients links (as the Recipes
 * sections count them, from the section itself rather than `cc-ingredients`, which may lag an edit).
 */
export function readHierarchy(app: App, store: CabinetStore, thresholds: RestockThresholds): HierarchyInput {
	const notes = store.notes();
	const stock = new Map<string, StockInfo>();
	const recipeLinks: string[][] = [];
	for (const note of notes) {
		const file = app.vault.getAbstractFileByPath(note.path);
		if (!(file instanceof TFile)) continue;
		const cache = app.metadataCache.getFileCache(file);
		if (note.kind === 'bottle' || note.kind === 'ingredient') {
			const properties: Record<string, unknown> = cache?.frontmatter ?? {};
			const level = stockLevel(stockSnapshot(note, properties), thresholds);
			stock.set(note.path, {
				text: describeStock(readStockState(note.kind, properties)),
				stocked: level === 'stocked' || level === 'low',
				staple: note.kind === 'ingredient' && properties[PROP.form] === KITCHEN_STAPLE_FORM,
			});
		} else if (note.kind === 'recipe' && cache) {
			recipeLinks.push(
				ingredientLinkTargets(cache)
					.map((target) => store.resolve(target, note.path)?.path)
					.filter((path): path is string => !!path),
			);
		}
	}
	return { notes, stock, recipeLinks };
}

/** Other stock whose Form is Kitchen staple, which isn't part of the hierarchy. */
export function readStaples(app: App, notes: readonly CabinetNote[]): Set<string> {
	const staples = new Set<string>();
	for (const note of notes) {
		if (note.kind !== 'ingredient') continue;
		const file = app.vault.getAbstractFileByPath(note.path);
		if (!(file instanceof TFile)) continue;
		if (app.metadataCache.getFileCache(file)?.frontmatter?.[PROP.form] === KITCHEN_STAPLE_FORM)
			staples.add(note.path);
	}
	return staples;
}
