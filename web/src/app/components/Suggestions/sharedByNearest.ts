import type { Suggestion } from '../../data/suggestions';

/** What a similar entry can lend a new one. */
export type NearEntry = { place: string | null; tags: string[] };

// Further down, "similar" says little: in a collection of one kind of thing every entry is near.
const NEAREST = 3;

/** The values at least `least` of the lists hold, the most widely held first, then in the order they came. */
function heldBy(lists: string[][], least: number): string[] {
  const holders = new Map<string, number>();
  for (const value of lists.flatMap((list) => [...new Set(list)])) {
    holders.set(value, (holders.get(value) ?? 0) + 1);
  }
  return [...holders]
    .filter(([, count]) => count >= least)
    .sort(([, a], [, b]) => b - a)
    .map(([value]) => value);
}

/** The tags and the place at least two of the nearest entries share, or the only one's own. */
export function sharedByNearest(nearestFirst: NearEntry[]): Suggestion {
  const nearest = nearestFirst.slice(0, NEAREST);
  const least = Math.min(nearest.length, 2);
  const places = heldBy(
    nearest.map(({ place }) => (place ? [place] : [])),
    least,
  );
  return {
    title: null,
    other_titles: [],
    place: places.at(0) ?? null,
    tags: heldBy(
      nearest.map(({ tags }) => tags),
      least,
    ),
    text: null,
  };
}
