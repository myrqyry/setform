import { describe, expect, it } from 'vitest';
import { SHOWCASE_PRESETS } from '../presets';
import { filterPresets, fuzzyScore, fuzzyScoreFields } from './fuzzy';

describe('fuzzyScore', () => {
  it('returns 0 for empty or whitespace queries', () => {
    expect(fuzzyScore('', 'Mercury Proof')).toBe(0);
    expect(fuzzyScore('   ', 'Mercury Proof')).toBe(0);
  });

  it('returns -1 when target is empty or characters do not match in order', () => {
    expect(fuzzyScore('abc', '')).toBe(-1);
    expect(fuzzyScore('xyz', 'Mercury Proof')).toBe(-1);
    expect(fuzzyScore('pm', 'Mercury Proof')).toBe(-1);
  });

  it('ranks prefix matches above mid-string substrings and sparse subsequences', () => {
    const prefix = fuzzyScore('merc', 'Mercury Proof');
    const midWord = fuzzyScore('merc', 'LiquidMercury');
    const subsequence = fuzzyScore('mrcp', 'Mercury Proof');

    expect(prefix).toBeGreaterThan(midWord);
    expect(midWord).toBeGreaterThan(subsequence);
    expect(subsequence).toBeGreaterThan(0);
  });

  it('gives a word-boundary bonus after space, hyphen, or colon and ignores case', () => {
    const boundary = fuzzyScore('PROOF', 'Mercury Proof');
    const midWord = fuzzyScore('proof', 'reproofed');

    expect(boundary).toBeGreaterThan(midWord);
    expect(fuzzyScore('chrome', 'liquid-chrome')).toBeGreaterThan(fuzzyScore('chrome', 'dichrome'));
  });
});

describe('fuzzyScoreFields', () => {
  it('returns 0 for blank queries and -1 when no fields match', () => {
    expect(fuzzyScoreFields('  ', ['Mercury Proof', 'chrome'])).toBe(0);
    expect(fuzzyScoreFields('zzz', [undefined, '', 'Mercury Proof'])).toBe(-1);
  });

  it('prioritizes earlier fields (label) over later fields (tags/blurb)', () => {
    const labelHit = fuzzyScoreFields('chrome', ['Chrome Proof', 'metallic', 'shiny finish']);
    const blurbHit = fuzzyScoreFields('chrome', ['Steel Proof', 'metallic', 'Chrome finish']);

    expect(labelHit).toBeGreaterThan(blurbHit);
  });
});

describe('filterPresets', () => {
  it('returns all presets unfiltered when query is empty and category is All', () => {
    const result = filterPresets(SHOWCASE_PRESETS, '', 'All');
    expect(result).toHaveLength(SHOWCASE_PRESETS.length);
    expect(result.map((p) => p.id)).toEqual(SHOWCASE_PRESETS.map((p) => p.id));
  });

  it('filters by category chip', () => {
    const thermal = filterPresets(SHOWCASE_PRESETS, '', 'Thermal');
    expect(thermal.length).toBeGreaterThan(0);
    expect(thermal.every((p) => p.category === 'Thermal')).toBe(true);
  });

  it('ranks exact label matches first and matches by tags, engine, and subsequence', () => {
    const mercury = filterPresets(SHOWCASE_PRESETS, 'mercury', 'All');
    expect(mercury[0]?.id).toBe('mercury-proof');

    const byTag = filterPresets(SHOWCASE_PRESETS, 'infrared', 'All');
    expect(byTag.some((p) => p.id === 'thermal-melt')).toBe(true);

    const byEngine = filterPresets(SHOWCASE_PRESETS, 'ripple-echo', 'All');
    expect(byEngine.length).toBeGreaterThan(0);
    expect(byEngine.every((p) => p.engine === 'ripple-echo')).toBe(true);

    const bySubseq = filterPresets(SHOWCASE_PRESETS, 'thmlt', 'All');
    expect(bySubseq[0]?.id).toBe('thermal-melt');
  });

  it('returns empty array when category and query do not intersect', () => {
    expect(filterPresets(SHOWCASE_PRESETS, 'mercury', 'Thermal')).toEqual([]);
  });
});
