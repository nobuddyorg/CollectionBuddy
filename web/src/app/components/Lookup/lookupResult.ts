import type { SimilarEntry } from '../../data/fingerprints';

// Cosine distances from the evaluation in design-decisions.md ("Why the lookup compares DINOv2 fingerprints, exactly, in Postgres").
export const STRONG_MATCH_DISTANCE = 0.2;
export const SIMILAR_DISTANCE = 0.35;

/** The photo a card shows: the thumbnail where there is one. */
export const shownPath = (entry: SimilarEntry) =>
  entry.path_thumb ?? entry.path_full;

/** Cards a result shows at most. */
export const SHOWN_MATCHES = 6;

export type LookupResult =
  | { kind: 'strong'; matches: SimilarEntry[] }
  | { kind: 'similar'; matches: SimilarEntry[] }
  | { kind: 'nothing' };

/** The entries close enough to show, nearest first, and which of the three answers they make. */
export function lookupResultOf(nearestFirst: SimilarEntry[]): LookupResult {
  const matches = nearestFirst
    .filter((entry) => entry.distance < SIMILAR_DISTANCE)
    .slice(0, SHOWN_MATCHES);
  if (matches.length === 0) return { kind: 'nothing' };
  if (matches[0].distance < STRONG_MATCH_DISTANCE) {
    return { kind: 'strong', matches };
  }
  return { kind: 'similar', matches };
}
