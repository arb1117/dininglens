import { scoreItem, scoreMeal, levelFor } from './scanConfidence';

describe('scoreItem', () => {
  it('rates a printed label as high', () => {
    expect(scoreItem({ source: 'label', portion: 'printed' })).toMatchObject({ level: 'high', score: 0.95 });
  });

  it('drops a barcode with missing macros to medium and says why', () => {
    const result = scoreItem({ source: 'barcode', portion: 'printed', missingNutrients: 2 });
    expect(result.level).toBe('medium');
    expect(result.reasons).toContain('2 macros not listed (counted as 0)');
  });

  it('rates a confident dining-hall match with counted servings as high', () => {
    expect(scoreItem({ source: 'menu', aiConfidence: 0.9, matchScore: 1, portion: 'counted' }).level).toBe('high');
  });

  it('rates a confident AI photo estimate as medium', () => {
    expect(scoreItem({ source: 'ai', aiConfidence: 0.9, portion: 'measured' }).level).toBe('medium');
  });

  it('rates an uncertain AI photo estimate as low and says why', () => {
    const result = scoreItem({ source: 'ai', aiConfidence: 0.4, portion: 'visual' });
    expect(result.level).toBe('low');
    expect(result.reasons).toContain('AI wasn’t sure what this food is');
  });

  it('rewards the user setting the amount', () => {
    const guessed = scoreItem({ source: 'ai', aiConfidence: 0.9, portion: 'visual' });
    const set = scoreItem({ source: 'ai', aiConfidence: 0.9, portion: 'user' });
    expect(set.score).toBeGreaterThan(guessed.score);
  });

  it('notes a fuzzy menu-name match', () => {
    expect(scoreItem({ source: 'chain', aiConfidence: 0.9, matchScore: 0.7, portion: 'counted' }).reasons)
      .toContain('Matched to a menu item by a similar name');
  });

  it('treats database picks as identified by the user', () => {
    expect(scoreItem({ source: 'manual', aiConfidence: 0.1, portion: 'user' }).level).toBe('high');
  });
});

describe('scoreMeal', () => {
  it('weights items by calories', () => {
    const big = { calories: 900, result: scoreItem({ source: 'ai', aiConfidence: 0.4, portion: 'visual' }) };
    const small = { calories: 100, result: scoreItem({ source: 'label', portion: 'printed' }) };
    expect(scoreMeal([big, small])?.level).toBe('low');
    expect(scoreMeal([{ ...big, calories: 100 }, { ...small, calories: 900 }])?.level).toBe('high');
  });

  it('summarizes item levels and handles empty meals', () => {
    const meal = scoreMeal([
      { calories: 200, result: scoreItem({ source: 'label', portion: 'printed' }) },
      { calories: 200, result: scoreItem({ source: 'ai', aiConfidence: 0.4, portion: 'visual' }) },
    ]);
    expect(meal?.reasons[0]).toBe('Items by confidence: 1 high, 1 low');
    expect(scoreMeal([])).toBeNull();
  });
});

it('uses the documented thresholds', () => {
  expect([levelFor(0.75), levelFor(0.74), levelFor(0.5), levelFor(0.49)]).toEqual(['high', 'medium', 'medium', 'low']);
});
