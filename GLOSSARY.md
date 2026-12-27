# Cocktail Cabinet

Language for cocktail recipes, ingredients, and cabinet inventory.

## Language

**Bottle**:
A named spirit, liqueur, or other bottled cocktail ingredient, with characteristics such as bottle volume and alcohol strength; referencing a bottle does not imply it is owned. For example, Angostura Bitters is a bottle whose ingredient type is Aromatic Bitters.
_Avoid_: Product

**Ingredient stock**:
A **Bottle** or other stock (a fresh, prepared, homemade, or bought ingredient that isn't a bottle, including **Kitchen staples**): what the cabinet has, or could have, on hand. Where a recipe needs an **Ingredient type**, ingredient stock that provides it acts as its source; "source" names that role, not the thing.
_Avoid_: Stock source, Ingredient source

**Ingredient category**:
An optional broad classification of ingredient families, such as Spirit or Juice.

**Ingredient family**:
An optional grouping of ingredient types, such as Rum, Bitters, or Citrus juice. A family may belong to a category or stand on its own.
_Avoid_: Subcategory

**Ingredient type**:
A specific kind of ingredient, such as rye whiskey, lime juice, or 2:1 demerara syrup. Differences that would change the cocktail recipe can distinguish ingredient types; differences in how an ingredient is sourced do not inherently do so.

**Catch-all type**:
An ingredient type grouping products without close substitutes, such as Amaro or Specialty Bitters. Its bottles are likely substitutes for each other, offered but not assumed.

**Named substitute**:
An ingredient type another type lists in `cc-substitutes`, such as Pastis for Absinthe. Its bottles are offered when nothing that fits is in stock, never assumed. One way.

**Subtype**:
A narrower kind of an ingredient type, such as Bonded Bourbon under Bourbon, linked to its type through `cc-type`. Its bottles fill recipes calling for the type; the type's other bottles are only likely substitutes for it. One level deep.

**Kitchen staple**:
An everyday ingredient, such as salt, mint, or saline solution, tracked as itself rather than as a source of an ingredient type, because which brand or batch it is doesn't matter.
_Avoid_: Pantry item, Grocery

**Ingredient note**:
A cabinet note a recipe ingredient can link to: a bottle, other stock, ingredient type, family, or category. Recipes are cabinet notes but not ingredient notes.
_Avoid_: Cabinet note, when only ingredient notes are meant

**Unlinked line**:
A measured recipe ingredient line without a cabinet link, so logging can't subtract it. Linking keeps the recipe's wording as the link's display text.

**One-off**:
A drink logged without a recipe note, recorded only as its ingredients in the daily note, optionally named, and possibly a riff on a recipe. Saving it as a recipe turns its daily entry into an ordinary made line.
_Avoid_: Draft recipe, Scratch recipe

**Recipe ingredient**:
An ingredient requirement in a cocktail recipe, which may name a bottle, an ingredient type, or a broader classification such as rum.

**Stock tracking**:
The method chosen for an **Ingredient stock** to describe how much is available: volume tracking or status tracking.

**Volume tracking**:
Stock recorded as milliliters remaining, with measured consumption deducted from that quantity. Bottles can additionally have unopened stock.

**Status tracking**:
Stock described by a manually maintained Unknown, Have, Low, or Out status, without asserting an exact quantity.

**Shopping list item**:
An **Ingredient type** or **Ingredient stock** explicitly marked for purchase or replenishment, independently of its stock level.

**Brandy**:
Aged grape brandy as an ingredient type: what a recipe means by plain brandy. Cognac and Armagnac are its subtypes, so their bottles fill recipes calling for brandy. It sits in **Brandy Family**, the family of spirits distilled from fruit, with Apple Brandy and Kirsch. See the [brandy organization](docs/brandy-organization.md).

**Apple Brandy**:
Apple brandy of any style as an ingredient type. Bonded Apple Brandy, Applejack, and Calvados are its subtypes, so their bottles fill recipes calling for apple brandy.

**Amaro Family**:
A grouping of bitter liqueur types, including the general Amaro type and specialized styles such as Fernet and Artichoke Amaro.

**Amaro**:
A general bitter herbal liqueur ingredient type for bottles such as Averna, Montenegro, Meletti, Lucano, and Nonino. Their flavors, sweetness, and strengths vary.

**Red Bitter Liqueur**:
The Campari-style bitter-liqueur recipe role, separate from the Aperol-style role. Color alone does not determine membership.

**Orange Bitter Liqueur**:
The Aperol-style bitter-liqueur recipe role, including Mari Gold, separate from Red Bitter Liqueur and Orange Liqueur.

**Gentian Liqueur**:
The gentian bitter-liqueur recipe role, including Salers, Suze, Avèze, and, in this cabinet, Bitter Bianco.

**Orange Liqueur**:
A broad ingredient type encompassing triple sec, curaçao, and brandy- or rum-based orange liqueurs, without ranking bottles as closer alternatives to one another.

**Contemporary Gin**:
A gin ingredient type emphasizing distinctive citrus, floral, herbal, or other botanical profiles outside the London Dry recipe role.

**Crème de Menthe**:
A sweet mint liqueur, including clear expressions such as Menthe-Pastille, with a distinct recipe role from Green Herbal Liqueur.

**Vermouth Amaro**:
A bitter-vermouth ingredient type represented by Punt e Mes and Cocchi Dopo Teatro, distinct from ordinary Sweet Vermouth.

**Vanilla Syrup**:
A vanilla-flavored sugar syrup whose preparation and concentration can vary.
