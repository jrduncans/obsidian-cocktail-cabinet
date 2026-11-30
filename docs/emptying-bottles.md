# Emptying bottles and splitting lines

Drafted on 2026-11-30 from a conversation the same day. The situations and directions below are agreed; the details are [open](#open-questions). The split's starting amounts were built the same day.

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
- **Edit stock in the review is for missing stock.** It stays on short or out sources, for situation 1, with a label saying so (such as **Fix stock**), and comes off rows that aren't short. Emptying a bottle while pouring is the choice above, not a stock edit.

## Open questions

To settle once the directions are built out:

1. **What counts as poured when a bottle is emptied.** The line as written, or what the record held? [Short pours](cabinet-design.md#short-pours) chose the line as written for the daily entry and the alcohol estimate, with stock taking what the source held. Whether that holds when the record says there's more (3, 4) is open: in 4 the extra may go into the drink.
2. **Sealed spares.** Should emptying a bottle ever open and empty its sealed spares, as **Use what's left** does now? **Finished** leaves them alone.
3. **Splits that don't add up.** Block, warn, or allow? Allowing covers making a drink stronger on purpose.
4. **Where the topper's amount lives.** Whether one part can always take whatever the others leave, beyond the ran-out case.
5. **Buttons, not keywords.** A typed word is hard to discover, above all on mobile; the choices should be controls in the review.
