// Feelings, grouped by the four quadrants of the circumplex model. The feeling map is always a
// 2 × 2, so the mood model and the screen share the same four quadrants.
//
//   x: unpleasant → pleasant      y: more energy (top) → less energy (bottom)
//
// Colour is systematic, not decorative:
//   - HUE = quadrant, using the four most universally named colours (red, yellow, blue, green).
//   - DEPTH = intensity within the quadrant (deepest = strongest).
// Every text/background pair is ≥ 4.5:1 (large text); most are ≥ 7:1.
// The word the user chooses is the word used, verbatim.

const INK = "#141414";
const WHITE = "#FFFFFF";

export const FAMILIES = [
  {
    id: "red", q: 0, base: "#EC5D4F", light: "#F7B0A6",
    words: [
      { word: "Angry", color: "#A72A22", text: WHITE },
      { word: "Stressed", color: "#EC5D4F", text: INK },
      { word: "Frustrated", color: "#F7B0A6", text: INK },
    ],
  },
  {
    id: "yellow", q: 1, base: "#FFC233", light: "#FFE48A",
    words: [
      { word: "Excited", color: "#E89B00", text: INK },
      { word: "Delighted", color: "#FFC233", text: INK },
      { word: "Happy", color: "#FFE48A", text: INK },
    ],
  },
  {
    id: "blue", q: 2, base: "#5B8CEB", light: "#B4CBF5",
    words: [
      { word: "Sad", color: "#1F4FB8", text: WHITE },
      { word: "Disappointed", color: "#5B8CEB", text: INK },
      { word: "Fed up", color: "#B4CBF5", text: INK },
    ],
  },
  {
    id: "green", q: 3, base: "#3DB46E", light: "#B2E3C3",
    words: [
      { word: "Grateful", color: "#1A6B42", text: WHITE },
      { word: "Content", color: "#3DB46E", text: INK },
      { word: "Calm", color: "#B2E3C3", text: INK },
    ],
  },
];

/** The family a word belongs to, or null. */
export const familyOf = (word) => FAMILIES.find((f) => f.words.some((w) => w.word === word)) ?? null;
