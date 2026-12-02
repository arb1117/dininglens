// Confidence scoring for logged food. The criteria are documented in
// docs/CONFIDENCE.md; keep the two in sync when changing any number here.

export type NutritionSource = 'label' | 'barcode' | 'menu' | 'manual' | 'chain' | 'menu_estimate' | 'ai';

// How the amount eaten was determined.
// printed: the serving printed on a label or package
// user:    the user set the amount or count themselves
// counted: AI counted discrete items or menu servings
// measured: AI estimated a weight or volume from the photo
// visual:  only a small/medium/large portion guess
export type PortionBasis = 'printed' | 'user' | 'counted' | 'measured' | 'visual';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type ConfidenceInput = {
  source: NutritionSource;
  // Model's certainty (0–1) that it identified the food correctly.
  aiConfidence?: number;
  // How closely the identified name matched a menu item (0–1).
  matchScore?: number;
  portion: PortionBasis;
  // Number of macros the source didn't report (shown as 0).
  missingNutrients?: number;
};

export type ConfidenceResult = { score: number; level: ConfidenceLevel; reasons: string[] };

// 1. Where the nutrition numbers come from.
const SOURCE: Record<NutritionSource, { weight: number; reason: string }> = {
  label:         { weight: 0.95, reason: 'Numbers read from a printed nutrition label' },
  barcode:       { weight: 0.95, reason: 'Package nutrition from the barcode database' },
  menu:          { weight: 0.9,  reason: 'Published dining-hall nutrition' },
  manual:        { weight: 0.85, reason: 'Chosen from a food database' },
  chain:         { weight: 0.8,  reason: 'Built-in chain menu (may be out of date)' },
  ai:            { weight: 0.65, reason: 'Nutrition estimated by AI from the photo' },
  menu_estimate: { weight: 0.6,  reason: 'Nutrition estimated by AI from menu text' },
};

// 3. How the amount eaten was determined.
const PORTION: Record<PortionBasis, { weight: number; reason: string }> = {
  printed:  { weight: 1,    reason: 'Serving size from the package' },
  user:     { weight: 1,    reason: 'Amount set by you' },
  counted:  { weight: 0.95, reason: 'Items or servings counted from the photo' },
  measured: { weight: 0.85, reason: 'Amount estimated from the photo' },
  visual:   { weight: 0.75, reason: 'Portion size guessed from the photo' },
};

export const HIGH_THRESHOLD = 0.75;
export const MEDIUM_THRESHOLD = 0.5;
const MISSING_NUTRIENT_PENALTY = 0.15;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function levelFor(score: number): ConfidenceLevel {
  if (score >= HIGH_THRESHOLD) return 'high';
  if (score >= MEDIUM_THRESHOLD) return 'medium';
  return 'low';
}

export function scoreItem(input: ConfidenceInput): ConfidenceResult {
  const source = SOURCE[input.source];
  const portion = PORTION[input.portion];
  const reasons = [source.reason];

  // 2. Whether the food was identified correctly. Labels, barcodes and database
  // picks are identified by the user or the package; everything else relied on AI.
  let identification = 1;
  if (input.source !== 'label' && input.source !== 'barcode' && input.source !== 'manual') {
    const certainty = clamp01(Math.min(input.aiConfidence ?? 0.7, input.matchScore ?? 1));
    identification = 0.6 + 0.4 * certainty;
    if (certainty < 0.6) reasons.push('AI wasn’t sure what this food is');
    else if ((input.matchScore ?? 1) < 1) reasons.push('Matched to a menu item by a similar name');
  }

  reasons.push(portion.reason);

  // 4. Missing data the source didn't report.
  const missing = Math.max(0, input.missingNutrients ?? 0);
  const completeness = clamp01(1 - MISSING_NUTRIENT_PENALTY * missing);
  if (missing > 0) reasons.push(`${missing} macro${missing > 1 ? 's' : ''} not listed (counted as 0)`);

  const score = Math.round(source.weight * identification * portion.weight * completeness * 100) / 100;
  return { score, level: levelFor(score), reasons };
}

// Meal confidence: calorie-weighted, so a big uncertain item matters more than a
// small one. Zero-calorie items fall back to an equal share.
export function scoreMeal(items: { calories: number; result: ConfidenceResult }[]): ConfidenceResult | null {
  if (!items.length) return null;
  const weights = items.map(i => Math.max(0, i.calories) || 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const score = Math.round(items.reduce((sum, i, idx) => sum + i.result.score * weights[idx], 0) / total * 100) / 100;
  const counts = { high: 0, medium: 0, low: 0 };
  for (const i of items) counts[i.result.level]++;
  const parts = (['high', 'medium', 'low'] as const)
    .filter(level => counts[level] > 0)
    .map(level => `${counts[level]} ${level}`);
  return { score, level: levelFor(score), reasons: [`Items by confidence: ${parts.join(', ')}`] };
}
