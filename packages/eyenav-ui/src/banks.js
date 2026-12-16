// The overlay's banks of nine answers (from PR #9), in ring order. Each bank is read row by row:
//   top row = positive (↑, green), middle = neutral (–, sand), bottom = negative (↓, red).
//   The colours come from the feeling palette's pleasant ↔ unpleasant axis; the mark repeats the meaning.
//
// The centre (index 4) is null: that cell holds the context panel, a safe place to rest your eyes.
//
// DRAFT WORDING from PR #9 — nobody who would use the board has reviewed it yet.

export const BANKS = [
  {
    id: "answer", name: "Answer", mode: "ask",
    tiles: ["Yes", "Yes, do it", "Thank you", "Not sure", null, "Something else", "No", "Not that", "Stop"],
  },
  {
    id: "steer", name: "Steer", mode: "tell",
    tiles: ["Keep going", "Next step", "Read it out", "Slow down", null, "Say it again", "Undo that", "Go back", "Start again"],
  },
  {
    id: "me", name: "Me", mode: "tell",
    tiles: [
      "I'm happy", "I'm okay", "That helped",
      "I'm tired", null, "I'm confused",
      "Something's wrong", "I'm uncomfortable", "Get me a person",
    ],
  },
];

/** Normalises a tile to { label, row, tone }. */
export const tileOf = (t, i) => {
  const o = typeof t === "string" ? { label: t } : t;
  const row = Math.floor(i / 3);
  return { label: o.label, row, tone: ["up", "level", "down"][row] };
};

/**
 * Double-blink commands on a 3 × 3 — the same cells on every board, everywhere in the app:
 *   3 middle-left  → previous bank      5 middle-right → next bank
 *   6 bottom-left  → Ask                7 bottom-middle → hide / show      8 bottom-right → Tell
 */
export const COMMAND_CELLS = { prev: 3, next: 5, ask: 6, hide: 7, tell: 8 };
