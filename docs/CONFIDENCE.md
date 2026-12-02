# Scan confidence criteria

Every item on the results screen shows **High**, **Medium** or **Low confidence**. Tap the level to see the reasons. The meal gets an overall level too. The logic lives in `src/utils/scanConfidence.ts`; keep this document in sync with it.

## How an item is scored

Four factors, each between 0 and 1, are multiplied together.

### 1. Nutrition source: where the numbers come from

| Source | Weight |
|---|---|
| Printed nutrition label (🏷 scan) | 0.95 |
| Barcode (package data) | 0.95 |
| Published dining-hall menu | 0.90 |
| Food database pick (search) | 0.85 |
| Built-in chain menu (may be out of date) | 0.80 |
| AI estimate from the photo | 0.65 |
| AI estimate from a restaurant's menu text | 0.60 |

### 2. Identification: did we recognize the right food?

- **Labels, barcodes and database picks:** 1.0. The package or the user identified the food.
- **Everything else** relied on AI: `0.6 + 0.4 × certainty`.
  - `certainty` is the lower of two numbers: the AI's own certainty, and how closely its name matched a menu item.
  - If the AI didn't report a certainty, 0.7 is assumed.
  - Below 0.6 certainty, the reasons say "AI wasn't sure what this food is".

### 3. Portion: how the amount eaten was determined

| Basis | Weight |
|---|---|
| Serving printed on the package | 1.00 |
| Amount or count set by the user | 1.00 |
| Items or menu servings counted from the photo | 0.95 |
| Weight or volume estimated from the photo | 0.85 |
| Only a small/medium/large portion guess | 0.75 |

Editing an item's amount or count turns its portion basis into "set by the user", which raises its confidence.

### 4. Completeness

The score drops by 0.15 for each macro the source didn't report, which is then counted as 0. For example, a barcode product that lists no fat.

## Levels

| Score | Level |
|---|---|
| 0.75 or higher | **High** |
| 0.50 to 0.74 | **Medium** |
| below 0.50 | **Low** |

## The whole meal

The meal score is the item scores averaged by calories, so a large uncertain item matters more than a small certain one. Zero-calorie items count equally. The reasons list how many items fall in each level.

## Examples

| Scan | Score | Level |
|---|---|---|
| Nutrition label | 0.95 | High |
| Dining-hall item, AI 90% sure, servings counted | 0.82 | High |
| Barcode with fat and protein missing | 0.66 | Medium |
| AI photo estimate, 90% sure, weight estimated | 0.53 | Medium |
| AI photo estimate, 40% sure, portion guessed | 0.37 | Low |

## Limits

- These weights are reasoned defaults, not measured accuracy. Once there's a labeled test set of meals, they should be calibrated against real errors.
- A photo item that happens to match a menu still counts as an AI estimate. Its nutrition may actually be better than the score suggests.
- Confidence is shown on the results screen only. It isn't saved with the meal yet.
