# Hierarchy pane and breadcrumb design

Drafted on 2026-11-28 from a conversation the same day, and agreed the same day with the recommended answer to each [open question](#decisions).

## Goal

Make the ingredient hierarchy visible. Each level is simple, but the extra links are what make it hard to follow: subtypes under types, other stock providing several types, catch-all types, families with no category (Bitters), types with no family, and recipes linking at any level. The [navigation in notes](cabinet-design.md#navigation-in-notes) Bases show one step up (the properties panel) and one step down (Families, Types, Stock). Nothing shows the whole shape, or the full chain above a note.

There are two parts:

1. **The hierarchy pane.** The whole tree in one place, to see how the cabinet is organized and find where something belongs.
2. **The breadcrumb.** The full chain above the current ingredient note, so you can see where it sits and move around nearby.

[Cabinet design](cabinet-design.md#obsidian-features-and-portability) asks custom UI to do something core features can't. Bases can't draw a tree or a chain of ancestors. Obsidian's graph view links notes without direction, and recipes crowd it out.

## The hierarchy pane

A main-area tab, opened with **Show ingredient hierarchy** (command ID `show-hierarchy`) and from a link on the Cocktail Cabinet note. Like **What can I make?**, it reuses an open view and follows the [upkeep views](cabinet-design.md#upkeep-views) rules: notes open in a split beside it (a tab on phones), with Page Preview and the link context menu.

### The tree

```
Show [All ▾]   Filter [            ]                         ⟳

▾ Spirit                                  41 types · 23 stocked
  ▾ Brandy Family                         4 types
    ▾ Brandy                              1 bottle · 14 recipes
      ▾ Cognac  subtype                   1 bottle · 3 recipes
          Pierre Ferrand 1840             88% (660 mL)
        Armagnac  subtype                 —
      Apple Brandy  ▸ 3 subtypes          2 bottles · 9 recipes
      Kirsch                              —
  ▸ Rum                                   28 types · 11 stocked
▾ Juice
  ▾ Citrus Juice
    ▾ Lime Juice                          1 source · 61 recipes
        Fresh Limes                       Have
▸ No category
    ▸ Bitters
▸ No family                               3 types
▸ Not classified                          2 bottles
```

- **Levels.** Category, then family, then type, then subtype, then stock (bottles and other stock). Names sort alphabetically within each level.
- **Gaps.** Families with no category go under **No category** at the end, and types with no family under **No family**. Bottles and other stock with no type go under **Not classified**, which is how misfiled notes turn up. Kitchen staples aren't part of the hierarchy and aren't shown.
- **Several types.** Other stock appears under every type it provides, marked "also provides …" with the other types.
- **Markers.** Subtypes say "subtype", catch-all types say "catch-all", and a collapsed type with subtypes says how many it has.
- **Counts.** A grouping row shows how many types it holds and how many are stocked. A type row shows its stock and how many recipes call for it, using the **Calls for** rule from the Recipes section, so the number matches the note. A stock row shows its amount in the Stock view's wording.
- **Recipes aren't rows.** There are too many; counts stand in for them.

### Controls

- **Show**: **All** (the whole catalog), **Stocked** (types with stock that isn't Out or zero), or **Used by recipes** (types at least one recipe calls for). Rows that don't match are hidden, along with groupings left empty. The parents of every matching row stay.
- **Filter**: matches names and aliases. Matching rows show with their parents, expanded.
- **Expand and collapse**: on each row, plus **Expand all** and **Collapse all** in the row's context menu. Which rows are open is saved in the view's state, so it survives a restart.
- **Refresh**: automatic when cabinet notes change, a second after the last change, as **What can I make?** does. The ⟳ button is there for anything missed.

### Reveal

**Reveal in ingredient hierarchy** works on category, family, type, bottle, and other-stock notes, from the command palette, the file menu, the note's More options menu, and the breadcrumb. It opens the pane (or reuses it), clears a filter that hides the note, expands the path to it, scrolls it into view, and highlights it.

## The breadcrumb

A line at the top of each category, family, type, bottle, and other-stock note:

```
Spirit › Brandy Family ▾ › Brandy ▾ › Cognac ▾                    ⊞
```

- **Segments.** Each segment above the note is a link, with Page Preview. The last segment is the note itself and isn't a link. A category's breadcrumb is just itself.
- **Going sideways or down.** The ▾ after a segment lists the notes directly under it, the families in a category, the types in a family, or a type's subtypes and stock. Selecting one opens it. This covers siblings and children without a separate menu for each.
- **Several types.** Other stock providing more than one type shows one line per type, up to three, then "and N more".
- **Gaps.** A missing level is skipped, not shown blank: Bitters › Aromatic Bitters. A bottle with no type shows "Not classified".
- **Reveal.** The ⊞ button at the end runs **Reveal in ingredient hierarchy**.
- **Where it's drawn.** The plugin draws it above the note's content, in reading view and in editing view: on desktop above the scrolling area, on mobile inside the note above its title (see slice 2). Nothing is written into the note, so it needs no "kept present" pass and leaves no trace with the plugin off, where the properties panel still shows the parent. Recipes don't get one.
- **Setting.** **Show breadcrumbs**, on by default, in Settings → Cocktail Cabinet.

## Graph and canvas

Looked at on 2026-11-28 as extras for anyone who wants them, after the pane and breadcrumb were agreed. **Open in graph** was agreed the same day as slice 3, built, and then dropped; the canvas proposal is not agreed scope.

### Graph view

Tried in the dev vault (Obsidian desktop, 647 nodes once recipes were filtered out):

- **Property links count.** `cc-type`, `cc-family`, and `cc-category` show as edges, so the hierarchy is in the graph with no extra work. Arrows point from child to parent.
- **Filtering out recipes works.** A search such as `path:/^Cocktails\/(Categories|Families|Types|Bottles|Ingredients)\//` keeps only ingredient notes. A plain `path:"Cocktails"` is a substring match and also picked up a `My Cocktails` folder, so the expression has to be anchored. Color groups by folder separate the levels clearly.
- **The global graph has one set of settings.** Setting its filter from the plugin wrote `.obsidian/graph.json`, replacing the user's own filter and color groups. A plugin shouldn't do that, so for the global graph the most the plugin can offer is a filter to copy.
- **A local graph keeps its own settings.** Settings passed in the local graph tab's view state stayed with that tab, and `graph.json` was untouched. A local graph follows the active note, so it fits beside a note, as Obsidian's **Open local graph** does. Passing options this way isn't a documented API.
- **Depth matters.** At depth 3, Brandy Family's graph climbed to Spirit and back down into every spirit family (63 nodes). Depth 2 shows the family, its category, and its types and their stock. That's a readable neighbourhood.
- **Layout.** Force-directed layout doesn't show levels; only color tells a family from a type. The whole cabinet at once is a tangle, readable only when zoomed in.

Agreed, then dropped, 2026-11-28: an **Open in graph** item on ingredient notes (command ID `open-in-graph`), in the file menu and More options rather than the header. It opens a local graph beside the note, at depth 2, with recipes and the cabinet's own notes filtered out, a color for each level, and arrows. The graph is Obsidian's own, so users can change the depth or filter in that tab. The filter is built from the cabinet's root folder setting. If Obsidian ignores the passed settings in a later release, the item still opens an ordinary local graph for the note. For the whole cabinet, the guide gives the search expression to paste into the global graph.

Dropped the same day, after it was built. Depth 2 left little to explore, and at the maximum depth (5) a local graph still stays within one category. The graph is only worth opening to explore, while the pane and breadcrumb give the useful view, so it didn't justify another command in every ingredient note's menus. Obsidian's own **Open local graph** works on cabinet notes as it is, and anyone wanting more can look for a graph plugin. What was learned stays above for reference.

### Canvas

Not tried. A generated `.canvas` could draw categories and families as nested groups, with types as cards linking to their notes (text cards, not file cards, which embed the whole note). It would render with the plugin off and work on mobile.

- **Against a kept-current canvas.** Canvas has no automatic layout, so the plugin would place every card, and rewriting it, as `Views/` files are, would undo anything the user moved. It would show the same thing as the pane, but stale until refreshed. Other stock under several types would need a card under each type or edges between groups.
- **Where it could earn its place.** As a one-off snapshot the user owns: **Export hierarchy to canvas**, for a family or category, writes a new canvas that's never touched again. That suits planning a reorganization, such as the [brandy](brandy-organization.md) or [rum](rum-organization-review.md) reviews: drag cards around, annotate, then make the changes in notes. Moving a card changes nothing in the cabinet, so it's a whiteboard, not an editor.

Proposal: no kept-current canvas. A snapshot export only if a reorganization calls for one.

## Mobile

Both appear on mobile. The pane is a full-width tab there, and its rows need touch-sized targets. The breadcrumb wraps onto a second line when it's too long. They are checked on a phone as other views were; no separate mobile design.

## Slices

1. **The pane.** The tree, gaps, markers, counts, **Show**, **Filter**, saved expansion, refresh, and opening notes. Tree building is pure code in `src/core/`, tested on its own. Built 2026-11-28 (`src/core/hierarchy.ts`, `src/ui/hierarchy-view.ts`) and tried on desktop in the dev vault; mobile not yet checked. Two details settled while building: a row's counts always describe the whole cabinet, not what **Show** or the filter left, and changing **Show** during a search opens the new matches' parents. Rows use Obsidian's own tree markup, so the pane looks like the file explorer.
2. **Reveal and the breadcrumb.** **Reveal in ingredient hierarchy**, the breadcrumb, and its setting. Built 2026-11-28 (`src/core/breadcrumb.ts`, `src/ui/breadcrumb.ts`) and tried on desktop in the dev vault, in reading and editing views; mobile not yet checked. Settled while building: the breadcrumb sits above the note's scrolling area, so it stays in view as the note scrolls, and the ▾ menus are Obsidian's own menus, native on macOS by default. Reveal shows stock under several types under the first, and on a kitchen staple says staples aren't part of the hierarchy. Fixed 2026-11-29 after a check on an iPhone: the bar above the scrolling area sat under the status bar and Obsidian's floating header, where it couldn't be read or tapped. On mobile it now goes inside the note, above the title, in both the editing and reading views, and scrolls with the note; desktop keeps the fixed bar. Obsidian moves the title and properties between the two views when the mode changes, so the breadcrumb is put back above them when it's no longer first. Checked in Obsidian's mobile emulation; the phone itself not yet.
3. ~~**Open in graph.**~~ Built and dropped 2026-11-28; see [Graph view](#graph-view).

## Decisions

Agreed 2026-11-28, each with the recommended answer.

1. **How the breadcrumb is drawn.** The plan above inserts it into the note view. Obsidian has no API for a slot above a note, so this depends on the view's layout and could break in a future release (the community Breadcrumbs plugin works this way). The alternative is a `Path` view in `Related.base`, embedded like the other sections. It renders without the plugin, but as a one-row table, with no ▾ menus, and every note would need another embed. Decided: draw it.
2. **What Show starts on.** **All** suits deciding where a new ingredient belongs; **Stocked** suits seeing what you have. Decided: **All**, remembered once changed.
3. **Stock rows.** Stock as rows under its type (as drawn) makes the tree about three times longer for a well-stocked cabinet. The alternative is counts only, with stock listed on the type note. Decided: rows, collapsed by default.
