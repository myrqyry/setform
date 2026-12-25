import type { PresetCategory, PresetManifest } from '../presets';

/**
 * Lightweight fuzzy matcher returning a positive rank score on match, or -1 on miss.
 * Prioritizes prefix matches, word-boundary hits, and consecutive character runs.
 */
export function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = target.toLowerCase();
  if (!t) return -1;

  const exactIdx = t.indexOf(q);
  if (exactIdx !== -1) {
    const boundaryBonus =
      exactIdx === 0 || t[exactIdx - 1] === ' ' || t[exactIdx - 1] === '-' || t[exactIdx - 1] === ':'
        ? 40
        : 0;
    return 120 + boundaryBonus - Math.min(exactIdx, 40) - Math.min(t.length - q.length, 30) * 0.25;
  }

  let qi = 0;
  let score = 0;
  let consecutive = 0;
  let firstMatch = -1;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      if (firstMatch === -1) firstMatch = ti;
      consecutive += 1;
      score += 8 + consecutive * 4;
      if (ti === 0 || t[ti - 1] === ' ' || t[ti - 1] === '-' || t[ti - 1] === ':') {
        score += 12;
      }
      qi += 1;
    } else {
      consecutive = 0;
    }
  }

  if (qi < q.length) return -1;
  return score - Math.min(firstMatch, 30) * 0.5 - Math.min(t.length, 80) * 0.1;
}

export function fuzzyScoreFields(query: string, fields: readonly (string | undefined)[]): number {
  const q = query.trim();
  if (!q) return 0;
  let best = -1;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (!f) continue;
    const raw = fuzzyScore(q, f);
    if (raw >= 0) {
      // Earlier fields (e.g., label) receive slight priority over tags/blurb
      const weighted = raw + Math.max(0, (fields.length - i) * 6);
      if (weighted > best) best = weighted;
    }
  }
  return best;
}

export function filterPresets(
  presets: readonly PresetManifest[],
  query: string,
  category: PresetCategory | 'All',
): PresetManifest[] {
  const byCategory =
    category === 'All' ? presets : presets.filter((p) => p.category === category);
  const q = query.trim();
  if (!q) return [...byCategory];

  const scored: Array<{ preset: PresetManifest; score: number }> = [];
  for (const preset of byCategory) {
    const score = fuzzyScoreFields(q, [
      preset.label,
      preset.category,
      preset.engineTag,
      preset.engine,
      preset.tags.join(' '),
      preset.blurb,
      preset.id,
    ]);
    if (score >= 0) {
      scored.push({ preset, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.preset);
}
