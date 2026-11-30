# Emptying bottles and splitting lines

Drafted on 2026-11-30 from a conversation the same day. The situations, directions, and [build design](#build-design) were agreed the same day, and the split's starting amounts built.

## Why

Splitting a 1½ oz line between bottles started the first row at "44.36 mL" and left the second blank, with a hint to type “rest” to finish what's open. Three problems came out of it:

- **The amount wasn't in your unit**, and a split that starts with the whole amount on one row isn't a split.
- **“rest” reads as the rest of the line**, but it means everything the record says is open in that bottle, whatever the line calls for and whatever the servings.
- **“Finish” means three things.** The split's “rest” takes what's open but won't open a sealed bottle. **Use what's left** ([short pours](cabinet-design.md#short-pours)) takes what's open and opens and empties sealed spares. **Edit stock → Finished** empties the open bottle and leaves sealed spares. Logging also opens the next sealed bottle on its own when the open one runs out.

The split itself, added 2026-11-09 for substitutes and finished bottles, never had a design record; this is its first.

## Built: where a split starts

Decided and built 2026-11-30. **Split between bottles…** starts with two rows that add up to the line, in amounts a jigger measures, in the unit chosen in **Amounts given in oz and mL**:

- **Ounces in whole quarters**, larger part first: ¾ oz is ½ oz and ¼ oz, 1¼ oz is ¾ oz and ½ oz, 1½ oz is ¾ oz and ¾ oz. A part can be smaller than ¼ oz only where the line itself is (⅞ oz is ½ oz and ⅜ oz).
- **mL in whole 5 mL**, the marking most metric jiggers have: 45 mL is 25 mL and 20 mL.
- **A line too small for that** (under ½ oz or 10 mL) is halved.

An even split was tried first the same day and dropped: halving ¾ oz gives ⅜ oz, which few jiggers measure. Starting with the whole amount and a blank row, as before, was rejected because it isn't a split.

## When the review is open

The logging review opens before you pour, and you tick lines off while making the drink and log after. So a source's state in the review is a prediction from the record, and what you learn while pouring comes later. The situations split along that line.

## Situations

Before pouring:

1. **Missing stock.** The record doesn't show stock you have, such as a bottle bought and never recorded, so a source looks short or out. This is a fix to the record before pouring.

While pouring, a bottle ends up empty:

2. **The record said it was short.** The recipe calls for 30 mL and the note says 20 mL open with no sealed bottles. You empty it into the drink anyway: either it held more than recorded, or you made the drink a little short. Today: **Use what's left**.
3. **The record said there was more.** The line's 1½ oz came out and the bottle is empty, though the note says 10 mL is still open. Today: log it, then **Edit stock → Finished** on the bottle.
4. **You finish it off by choice.** 23 mL is left and the recipe calls for 20 mL. Putting 3 mL back in the cabinet is pointless, so you pour the extra into the drink or drink it straight. The exact amount doesn't matter; what matters is the decision to empty the bottle. Today there's no way to say so in the review.
5. **It ran dry and you topped up from another bottle.** You see roughly how much the first bottle gave, since it went into an empty jigger, and pour the rest from the second. Today: “rest” on the first part empties it, and you subtract to type the topper's amount.

While pouring, on purpose:

6. **A blend**, such as ¾ oz each of two rums for a 1½ oz line. Plain amounts that should add up to the line. The starting split above fits it.

## Directions

Agreed 2026-11-30 as the direction; details follow in the build design.

- **One choice: empty this bottle.** Each mL source in the review can be marked as emptied by this drink, whether the record says it's short (2), says there's more (3), or you're finishing it off (4). It's offered on any mL source, not only a short one, and suggested on a short one. It replaces **Use what's left** and the “rest” keyword, so “finish” means one thing in the review.
- **Ran out, topped up from another.** For situation 5, the first bottle is marked emptied with the amount it gave, starting from what the record says is open, and the topper takes the line minus that. You adjust whichever side you're surer of; the plugin does the subtraction.
- **A running total on splits.** While the parts are edited, the split shows how they compare with the line, such as “1¼ of 1½ oz”, marked when they don't add up.
- **Edit stock in the review is for missing stock.** It stays on short or out sources, for situation 1, with a label saying so (such as **Fix stock**), and comes off rows that aren't short. Emptying a bottle while pouring is the choice above, not a stock edit. Revised in the build design: a short bottle asks how much is left now, which covers missing stock too, so **Edit stock** leaves the review.

## Build design

Agreed 2026-11-30, after two drafts the same day. The first put an Empty checkbox column in the Stock table, with **Empty it** and **Fix stock…** on short sources, and **Ran out, topped up from…** as another item in the bottle picker. It named what each control did to the record, not what happened at the counter, so none of it read clearly: what “Empty it” or a checkbox beside a stock row would do wasn't plain. The second moved everything to the ingredient row but mixed choices with what happened in one menu, and its short-bottle answers described the record (“I have more than that”). This one keeps two rules:

- **Ask on the ingredient's row**, where you're looking while you tick lines off, at the moment it matters. The Stock table is a read-only summary.
- **Ask about the bottle as it is now**, after pouring, in words about the bottle in front of you, never the record. Each answer says on the row what it will write.

### The row menu

Every measured row gets a ⋯ menu, like the recipe form's ingredient rows, in two groups:

```
1½ oz Aged Rum                      [Smith & Cross ▾]  [⋯]
                                     How to pour it
                                       Split between bottles
                                       Don't take it from my stock
                                     The bottle now
                                       It's empty now
                                       It ran out partway, so I topped up…
```

- **The bottle picker only picks the bottle**: bottles, likely substitutes, and **Other bottle…**. **Split between bottles…** and **Don't subtract** move out of it into the menu, the second renamed **Don't take it from my stock**.
- **“How to pour it”** holds choices, so its items are plain verbs. **“The bottle now”** holds what you found after pouring.

### Splits

Choosing **Split between bottles** replaces the row's picker with a bottle and an amount per part, so a picker and a split are never shown together:

```
1½ oz Aged Rum                                          [⋯]
   [Appleton 12 ▾]      [ ¾ oz ]  ✕
   [Smith & Cross ▾]    [ ¾ oz ]  ✕
   1½ of 1½ oz · Add bottle · Use one bottle
```

- **Starting amounts** are as [built](#built-where-a-split-starts). The first part's bottle is the one that was selected.
- **Two parts can be linked.** A link beside the two amounts ties them to the line: while linked, editing either sets the other to what's left of the line, every time; unlinked, each is its own amount. Selecting the link toggles it, and linking again sets the second part to the rest of the line. **Split between bottles** starts unlinked, since you're choosing each amount and may pour more or less on purpose; **It ran out partway** starts linked. With three or more parts the link goes and nothing changes on its own. Amounts are per serving. Changed 2026-11-30, after trying it: the first build filled in the other part only until you'd typed in both, which nothing on screen showed, so a second edit behaved differently from the first. Always adding up was rejected because a deliberate two-part over- or under-pour is worth keeping; styling the following part, or a label naming it, showed which part followed but not when it would stop.
- **The total** compares the parts with the line, such as “1¼ of 1½ oz, ¼ oz under”, marked when they don't add up. It doesn't block logging: a stronger pour can be on purpose.
- **Use one bottle** goes back to the picker with the first part's bottle.

### It ran out partway

**It ran out partway, so I topped up…** makes the same two-part layout, with the first bottle tagged “empty now”:

```
1½ oz Aged Rum                                          [⋯]
   [Appleton 12 ▾]      [ ½ oz ]  empty now
   [Smith & Cross ▾]    [ 1 oz ]  ✕
   1½ of 1½ oz
```

- **The first part** is the bottle that was selected. Its amount starts at what the record says is open, divided by servings, rounded to whole ¼ oz or 5 mL, at least one step and leaving at least one for the topper. When the record has nothing open, or as much as the line or more (so it's off, since the bottle ran out), the parts start as a split does: ¾ oz is ½ oz and ¼ oz. Changed 2026-11-30, after trying it: an empty record started both parts at half the line, ⅜ oz each, and a record above the line pushed nearly all of it onto the empty bottle.
- **The second part's** bottle picker opens; its amount is the rest of the line. The parts start linked, since you filled the jigger to the line: change either amount and the other follows.
- **The emptied bottle's amount doesn't change its stock**, which goes to empty either way. It says how much of the drink came from it, for the topper and the alcohol estimate.

### It's empty now

From the menu, or from the offer below, the row says what it will write, with a way back:

```
⅔ oz Falernum                      [Velvet Falernum ▾]  [⋯]
   Velvet Falernum will be set to empty.  Not empty
```

- **What it writes.** The open bottle goes to 0 mL, or other stock in mL to 0. Sealed bottles stay sealed, and none is opened for that bottle, whatever the line needs.
- **It's about the bottle**, so another row using the same bottle shows the same line, and **Not empty** on either takes it back. It empties the bottle once, whatever the servings.
- **A bottle with sealed spares** whose open one can't cover the pour isn't short: logging opens a spare, as now, which is usually what happened. **It's empty now** says it didn't.

### A pour that leaves only a little

When the pour would leave ½ oz (15 mL) or less in a bottle with no sealed spares, the row offers to finish it, for situation 4:

```
⅔ oz Falernum                      [Velvet Falernum ▾]  [⋯]
   Leaves 3 mL in the bottle.  It's empty now
```

### A short bottle

When the record says a bottle can't cover its pour and there are no sealed spares, the row asks instead of showing an error:

```
1 oz Orgeat                           [House Orgeat ▾]  [⋯]
   Your records show 10 mL of House Orgeat, less than the 30 mL this calls for.
   How much is left now?
   ( ) None, it's empty
   ( ) Some: [    ] mL
   ( ) It ran out partway, so I topped up…
```

- **None, it's empty** is **It's empty now** (situation 2).
- **Some** sets what's left after the pour, for stock the record was missing (situation 1): percent full for a bottle, as **Edit stock** takes it, mL for other stock. The row says “House Orgeat will be set to 15 mL.”
- **It ran out partway** makes the split above (situation 5).
- **Logging waits for an answer**, as it waits for a bottle to be selected.

### What leaves

**Use what's left**, the error rows with **Edit stock**, the gauge button on Stock rows, and the “rest” keyword with its hint. **Edit stock** stays on the bottle's own note. Splits aren't saved, so nothing needs migrating.

### Decisions

1. **What counts as poured.** The line as written, for the daily entry and the alcohol estimate, as [short pours](cabinet-design.md#short-pours) decided; for a split, the parts' amounts. Stock takes what the record held, or is set to what you said is left. In situation 4 the few mL of extra may go into the drink, but it's small and nobody measures it.
2. **Sealed spares.** Never opened or emptied by **It's empty now**. **Use what's left** opened and emptied them when too few covered the pour; emptying sealed bottles is a correction for **Edit stock**.
3. **Splits that don't add up.** Marked, not blocked.
4. **Where the topper's amount lives.** In the other of two linked parts. A part that always takes the rest was rejected as a second way to do the same thing.
5. **Controls, not keywords.**
6. **The finish-off offer** shows at ½ oz or 15 mL left. To revisit once it's been used.

### Related fix

The alcohol estimate reads a split line as all from its first part's source. It should weigh each part by its amount. That belongs in slice 2.

### Slices

1. **The bottle now.** Built 2026-11-30 and tried in tests only. The row menu, **It's empty now** and its row line, the finish-off offer, the short-bottle question, and removing **Use what's left**, the error rows' **Edit stock**, the Stock rows' gauge, and “rest”. Update [features](features.md), the guide, and [short pours](cabinet-design.md#short-pours) with a pointer here.
2. **Splits.** Built 2026-11-30 and tried in tests only. Parts replacing the picker, two-part splits that keep adding up, the total, **Use one bottle**, **It ran out partway**, and the estimate weighing each part.
