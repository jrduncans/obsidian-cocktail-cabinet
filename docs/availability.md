# Availability design

Drafted on 2026-11-21 from the [roadmap's Phase 5](roadmap.md#5-reach-retire-the-remaining-skills) and the [workflow assessment's resolver proposal](workflow-assessment.md#ingredient-rules-have-diverged). Reviewed the same day: the [decisions](#decisions) record what was agreed. Slices 1 and 2, the resolver and the CLI handlers, built 2026-11-21 and installed in `knowledge`, whose `cocktail-inventory-query` skill now calls them. Slices 3 and 4, **Can I make this?** and the **What can I make?** pane, built the same day and tested on desktop in the dev vault; all four slices are built. Mobile is not yet checked.

## Goal

Answer three questions from the cabinet itself, the same way in Obsidian and for agents:

1. **Can I make this?** One recipe, line by line, with the reason for each answer.
2. **What can I make?** Every recipe, sorted by how close it is, optionally narrowed to a bottle, a type, a rating, or a tag.
3. **What should I buy?** The missing ingredients that would unlock the most recipes, especially recipes one ingredient away.

It replaces the `knowledge` vault's `cocktail-inventory-query` skill, which reimplements the matching rules in prose over four Base queries. The plugin already has those rules in code for logging (`fitsLine`, `lesserType`, `swapTypes`, `relatedTargets`); the resolver reuses them, so a recipe that availability says you can make is one logging can fill.

## Availability is not consumption

Logging asks which bottle to draw down for a measured pour. Availability asks whether you have something that fits every line, measured or not. So the resolver differs from logging in three ways:

- **Unmeasured lines count.** Two dashes of Angostura, a sprig of mint, an egg white: logging skips them, but you can't make the drink without them.
- **A range needs its low end.** Added 2026-12-03: a `1–2 oz` line is short only when the bottles hold less than 1 oz ([ranges, dashes, and top-ups](cabinet-design.md#ranges-dashes-and-top-ups)).
- **Status-tracked stock counts.** Have and Low are in stock, as in the In stock Base (`hasStock`), not only positive mL (`isStocked`).
- **No choices.** It reports what fits; it never selects a bottle.

## Line states

Each Ingredients line gets one state, from the links on it (any link on the line is an alternative, as in logging):

| State          | Meaning                                                                                                                                                                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Have**       | A stocked source fits the line, by the logging rules: the named bottle or other stock, a same-type bottle (not within a catch-all), any bottle or other stock under a linked type, subtype, family, or category.                                                                                                     |
| **Low**        | Only sources that are Low fit: availability Low, or mL under the Restock thresholds (the existing settings, 10% and 70 mL by default). Counts as Have, flagged.                                                                                                                                                      |
| **Short**      | Volume-tracked sources fit, but together hold less than one serving's pour (10 mL of Campari for a 30 mL line). Only measured lines can be short.                                                                                                                                                                    |
| **Substitute** | Nothing fits, but a likely substitute is stocked: another bottle of a named bottle's catch-all type, a parent-type bottle for a subtype line, or a bottle of a type the line's type [names as a substitute](cabinet-design.md#named-substitutes). Named, never counted as Have, the same as logging's "Other Amaro". |
| **Unknown**    | The only fitting sources have availability Unknown or no tracking mode. Named, so you can go and look.                                                                                                                                                                                                               |
| **Missing**    | Nothing that fits is stocked or Unknown. A fitting source at zero or Out is named ("Out: Campari"), since it's what you'd rebuy.                                                                                                                                                                                     |
| **Not linked** | No link, or a link to a missing note. Never assumed on hand. Review unlinked ingredients is the fix.                                                                                                                                                                                                                 |

Families and categories never broaden a type line, and a type line never broadens to its siblings; [recipe specificity](cabinet-design.md#recipe-specificity-and-hierarchy) already settles that. Unlike the skill, a missing type line doesn't suggest stocked bottles of sibling types ([decision 4](#decisions)).

## Recipe status

A recipe takes its worst line, leaving out marked garnishes, in this order (best first):

1. **Can make**: every line Have or Low.
2. **With a substitute**: the rest Have, at least one Substitute.
3. **Check stock**: at least one Unknown, nothing worse.
4. **Missing one**: exactly one line Short, Missing, or Not linked.
5. **Missing more**: two or more.

By default, recipes within a status sort by rating (highest first, unrated last), then by least recently made, so a favorite you haven't had in a while comes first. Low lines and garnishes ([decision 2](#decisions)) show as caveats on each row, for example "Low: Campari · Unknown: Mint".

### Sorting

Built 2026-12-03. **Sort** in **What can I make?** orders recipes within each status; the statuses stay, since they answer whether you can make it. It lasts while the tab is open, like the filters, and the CLI keeps the default order.

| Sort                | Order within a status                         | Row value                                   |
| ------------------- | --------------------------------------------- | ------------------------------------------- |
| Highest rated       | The default, above                            | None (stars)                                |
| Least recently made | Never made, then oldest first                 | `2026-03-02` or `Never`                     |
| Recently added      | Newest `created` first, undated last          | `2026-11-20`                                |
| Lower alcohol       | Least per serving first; partial or none last | `1.2 drinks`, `≥ 0.5 drinks`, `No estimate` |

Ties go by rating, then name. Rating also gained **Unrated**.

- **One direction each.** Order controls, or both directions in the list, weren't worth it: the other direction is rarely wanted.
- **Never made first.** "Never made or made a long time ago" is one wish. Never made last, a separate Never made first sort, a Made filter, and an **Add filter…** menu were considered and dropped; a minimum rating or **Unrated** narrows the list instead.
- **Incomplete estimates last.** A partial estimate is a lower bound. In `knowledge`, surveyed 2026-12-03 before qualified amounts counted, 29 of 531 recipes were partial; the few missing a main ingredient would have come first. Hiding them, as the Recipes Base's Lower alcohol view does, would change which recipes are listed.
- **Bare values.** **Sort** already says what the value is, so rows don't repeat it.

## What to buy

From the same pass: each missing requirement (a type, bottle, or staple as linked) with the recipes it would move to Can make if bought, counting only recipes missing nothing else, and then the recipes it would bring one step closer. "Buy Orgeat: unlocks Mai Tai, Army & Navy, Japanese Cocktail." Rows can be added to the shopping list (`cc-shopping-list: true` on the type, bottle, or staple), each ticked by you; nothing is flagged automatically.

## Where it shows

- **What can I make?** A command, named in the Cocktail Cabinet note's Make a drink section. Opened in the right sidebar at first; since 2026-11-24 a main-area tab, with recipes opening in a split beside it ([upkeep views](cabinet-design.md#upkeep-views)): a section per recipe status (Can make and With a substitute open; long sections render when opened), filters for uses (any non-recipe note), rating, and tag; until 2026-11-24 it also had a **To buy** tab, now **What should I buy?**. Unlinked garnishes are left out of the pane's caveats; the recipe's own check lists them. Refreshes a second after cabinet notes change.
- **What should I buy?** A command opening its own main-area tab (built 2026-11-24): what each purchase unlocks (see [What to buy](#what-to-buy)), with a button marking a note for the shopping list (it never removes a flag). It was a **To buy** tab in **What can I make?** until then.
- **What can I make with this?** On bottle, other-stock, type, and family notes (file menu and More options, not the header): opens the pane filtered to recipes that use the note, by the [Recipes rule](cabinet-design.md#navigation-in-notes).
- **Can I make this?** On recipe notes (file menu and More options): the line table above in a small modal, with **Log this cocktail**, **Edit stock** for a Low, Short, Unknown, or empty source, and **Link…** for an unlinked line. Either fix re-checks the recipe from the files. A named bottle that ran out reads “Out: Campari”, with other empty bottles that would fit after it.
- **Agents**: CLI handlers (below).

The Recipes sections embedded in notes are core Bases and can't call the resolver; see [decision 1](#decisions).

## Agents: CLI handlers

Registered with `registerCliHandler`, which raised `minAppVersion` from 1.9.10 to 1.12.2 (decided while building: the Obsidian lint rule forbids feature-detecting it, and every vault in use runs 1.14.5). Mobile has no CLI, so the commands simply never run there. Read-only, JSON by default:

- `cocktail-cabinet:can-make path=<recipe>`: the recipe status and each line's state, sources, and reason.
- `cocktail-cabinet:makeable [uses=<note>] [status=…] [min-rating=…] [tag=…]`: recipes with status and caveats.
- `cocktail-cabinet:to-buy`: the What to buy list.

Paths in and out are vault-relative, as the Bases return them. The `knowledge` skill becomes a thin wrapper: run these, present the result, keep the response format and the privacy note. Writing (shopping flags) stays in Obsidian.

## Not stored

Availability is computed when asked and never written to recipe frontmatter. Stock changes several times a week, and a stored `cc-can-make` on 500 recipes would rewrite hundreds of synced, Git-tracked notes after every log. One pass over the cabinet is cheap: the store already holds every note's properties, and recipe lines come from `cc-ingredients` plus the Ingredients section, read only for recipes in view.

## Suggested slices

1. **Resolver as pure code.** `core/availability.ts`: line states and recipe status from notes, stock fields, and recipe text, reusing the logging rules and `hasStock`. Tests cover each state, alternatives on one line, catch-alls, subtypes, staples, other stock through Provides, and Short with several bottles.
2. **CLI handlers**, then rewrite the `knowledge` skill around them. The fastest way to retire the skill and to check the resolver against real data before any UI.
3. **Can I make this?** on recipes.
4. **What can I make?** pane with filters and What to buy, and **What can I make with this?** on ingredient notes.

## Decisions

Agreed on 2026-11-21, taking the recommendation on each.

1. **Bases.** The roadmap's [custom view](cabinet-design.md#navigation-in-notes) idea: a plugin-registered Bases view (`registerBasesView`, Obsidian 1.10) could show a status column in Recipes and in each note's Recipes section, but renders nothing with the plugin off and would raise `minAppVersion`. Skipped for now; the pane covers it. Revisit once the pane has been used for a while.
2. **Garnishes.** Lines marked as garnish ("Garnish:", "to garnish"). They never lower a recipe's status; they show as caveats ("No orange peel"). Many home bartenders skip garnishes, and the unlinked review already hides them by default.
3. **Not linked lines.** They count as Missing in the status (a recipe with an unlinked line can't be called makeable), with "not linked" as the reason, so linking fixes it. A separate caveat that doesn't affect status was rejected: it would make older, partly linked recipes look better than they are.
4. **Sibling suggestions.** The skill suggests stocked bottles of sibling types for a missing type (Rhum Agricole for a missing Aged Martinique Rum). Left out. Types exist because siblings aren't swaps, catch-alls and subtypes already cover the likely substitutes, and the agent can still suggest siblings in conversation.
    - Tested again 2026-12-26, as a hint naming stocked bottles of a missing type's family ("You have Pernod, also an Anise Spirit") without calling them substitutes. Against `knowledge`, 108 of the 219 recipes missing one ingredient would get a hint, and only about 44 of those were useful: a missing orgeat named grenadine and falernum, and dry vermouth named sweet. Being in the same family doesn't say whether a swap works, so absinthe got a [named substitute](cabinet-design.md#named-substitutes) instead.
5. **Servings.** Availability is for one serving. Short already catches the case that matters, and logging checks the real amount.
6. **Low.** Low counts as Can make, flagged. Treating it as Check stock would demote most of a well-used cabinet.
