import type { SimilarEntry } from '../../data/fingerprints';

// Cosine distances from the evaluation in design-decisions.md ("Why the lookup compares DINOv2 fingerprints, exactly, in Postgres").
export const STRONG_MATCH_DISTANCE = 0.2;
export const SIMILAR_DISTANCE = 0.35;

/** A strong match lies under this share of the third-nearest entry's distance; the third, so an item entered twice still counts. */
export const STRONG_MATCH_LEAD = 0.8;

/** The photo a card shows: the thumbnail where there is one. */
export const shownPath = (entry: SimilarEntry) =>
  entry.path_thumb ?? entry.path_full;

/** Cards a result shows at most. */
export const SHOWN_MATCHES = 6;

export type LookupResult =
  | { kind: 'strong'; matches: SimilarEntry[] }
  | { kind: 'similar'; matches: SimilarEntry[] }
  | { kind: 'nothing' };

/** Each entry of both lists once, at its smaller distance, nearest first. */
export function mergeNearest(
  first: SimilarEntry[],
  second: SimilarEntry[],
): SimilarEntry[] {
  const byEntry = new Map<string, SimilarEntry>();
  for (const entry of [...first, ...second].sort(
    (a, b) => a.distance - b.distance,
  )) {
    if (!byEntry.has(entry.item_id)) byEntry.set(entry.item_id, entry);
  }
  return [...byEntry.values()];
}

/** In a collection of one kind of thing every entry is near, so only one well ahead of the crowd is a strong match. */
function isStrongMatch(nearestFirst: SimilarEntry[]): boolean {
  const [nearest] = nearestFirst;
  const third = nearestFirst.at(2);
  return (
    nearest.distance < STRONG_MATCH_DISTANCE &&
    (third === undefined ||
      nearest.distance < STRONG_MATCH_LEAD * third.distance)
  );
}

/** The entries close enough to show, nearest first, and which of the three answers they make. */
export function lookupResultOf(nearestFirst: SimilarEntry[]): LookupResult {
  const matches = nearestFirst
    .filter((entry) => entry.distance < SIMILAR_DISTANCE)
    .slice(0, SHOWN_MATCHES);
  if (matches.length === 0) return { kind: 'nothing' };
  return { kind: isStrongMatch(nearestFirst) ? 'strong' : 'similar', matches };
}
