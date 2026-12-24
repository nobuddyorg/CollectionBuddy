// Per LOAD_PROFILE; seeds stay under the owner quotas of 50,000 entries, 10 MiB of text and 10,000 photographs, and the local stack's 500 sign-ups per 5 minutes.
// How often each entry repeats the filler sentence: mostly a line, some a paragraph, a few a page, since wide rows spill a search's sort to disk.
const EVERY_FOURTH_A_PAGE = [0, 1, 4, 30];
// Fewer pages for the larger seeds: with every fourth, their owner would pass the 10 MiB text quota (0046).
const EVERY_SIXTEENTH_A_PAGE = [
  0, 1, 0, 4, 0, 1, 0, 30, 0, 1, 0, 1, 0, 1, 0, 1,
];

const PROFILES = {
  normal: {
    vusScale: 1,
    stages: [
      ['30s', 1],
      ['2m', 1],
      ['15s', 0],
    ],
    descriptionRepeats: EVERY_FOURTH_A_PAGE,
    searchedItems: 10000,
    sharedItems: 300,
    population: { collectors: 50, entriesEach: 200 },
  },
  peak: {
    vusScale: 5,
    stages: [
      ['1m', 1],
      ['5m', 1],
      ['30s', 0],
    ],
    descriptionRepeats: EVERY_SIXTEENTH_A_PAGE,
    searchedItems: 25000,
    sharedItems: 1000,
    population: { collectors: 100, entriesEach: 250 },
  },
  stress: {
    vusScale: 20,
    stages: [
      ['2m', 0.25],
      ['2m', 0.5],
      ['2m', 1],
      ['2m', 1],
      ['1m', 0],
    ],
    descriptionRepeats: EVERY_SIXTEENTH_A_PAGE,
    searchedItems: 40000,
    sharedItems: 2000,
    population: { collectors: 200, entriesEach: 200 },
  },
};

export const PROFILE_NAME = __ENV.LOAD_PROFILE;
export const PROFILE = PROFILES[PROFILE_NAME];

if (!PROFILE) {
  throw new Error(
    `LOAD_PROFILE must be one of ${Object.keys(PROFILES).join(', ')}, not ${PROFILE_NAME}`,
  );
}
