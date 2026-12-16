import { FAMILIES } from "glance-ui";
import { Section } from "../App.jsx";
import { contrastRatio } from "../contrast.js";

/*
 * The rules of the system, from packages/glance-ui/README.md:
 * "2. Fixed places" and "3. Colour comes from the mood model, and only from it".
 */

const tokenValue = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const PLACES = [
  ["0", "Back*", true], ["1", "", false], ["2", "", false],
  ["3", "•• prev", true], ["4", "", false], ["5", "•• next", true],
  ["6", "•• Ask", true], ["7", "•• Hide/Show", true], ["8", "•• Tell", true],
];

const FAMILY_MEANING = [
  ["red", "unpleasant", "high"],
  ["yellow", "pleasant", "high"],
  ["blue", "unpleasant", "low"],
  ["green", "pleasant", "low"],
];

// README §3, answer-board rows: row = meaning, coloured from the valence tokens.
const VALENCE_ROWS = [
  ["top", "positive", "↑", "--pos", "--pos-strong"],
  ["middle", "neutral", "–", "--neu", "--neu-strong"],
  ["bottom", "negative", "↓", "--neg", "--neg-strong"],
];

function FixedPlaces() {
  return (
    <div className="rules">
      <div className="places" aria-label="Fixed places on a 3 × 3 grid">
        {PLACES.map(([cell, label, cmd]) => (
          <div key={cell} className={`place ${cmd ? "place-cmd" : ""}`}>
            <b>{cell}</b>{label && <span>{label}</span>}
          </div>
        ))}
      </div>
      <ul className="rule-list">
        <li><b>Bottom row, by double blink:</b> Ask on the left, <b>Hide/Show</b> in the middle, Tell on the right. The same on every screen that has them, matching Home, where Ask is left and Tell is right.</li>
        <li><b>Middle edges, by double blink:</b> previous and next (banks, pages).</li>
        <li><b>Cell 0:</b> Back, by long blink or dwell, on screens that go deeper. On the overlay it is an ordinary answer.</li>
        <li><b>The primary action</b> (Do it, Send, Home) is always on the bottom row of full-screen decision screens.</li>
        <li>When the overlay is hidden, only <b>•• Show</b> is left, in cell 7.</li>
      </ul>
    </div>
  );
}

function ColourFromMoodModel() {
  const byId = Object.fromEntries(FAMILIES.map((f) => [f.id, f]));
  const ink = tokenValue("--ink");
  return (
    <div className="rules">
      <ul className="rule-list">
        <li>Navigation is <b>paper</b> (<code>--paper {tokenValue("--paper")}</code>, <code>--paper-2 {tokenValue("--paper-2")}</code>) and <b>ink</b> (<code>--ink {ink}</code>). It never takes colour.</li>
        <li><b>Feelings</b> take their family colour (feelings.js). Hue is the quadrant of the mood model, and depth is intensity:</li>
      </ul>
      <table className="scale feel-table">
        <thead><tr><th>Colour</th><th>Feeling</th><th>Energy</th></tr></thead>
        <tbody>
          {FAMILY_MEANING.map(([id, feeling, energy]) => (
            <tr key={id}>
              <td><i className="feel-dot" style={{ background: byId[id].base }} />{id}</td>
              <td>{feeling}</td><td>{energy}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="rule-list">
        <li><b>Answer boards</b> (the overlay) colour each row by meaning, using the model's pleasant ↔ unpleasant axis:</li>
      </ul>
      <table className="scale feel-table">
        <thead><tr><th>Row</th><th>Meaning</th><th>Mark</th><th>Colour (wash / looked at)</th><th>Ink contrast</th></tr></thead>
        <tbody>
          {VALENCE_ROWS.map(([row, meaning, mark, wash, strong]) => {
            const w = tokenValue(wash), s = tokenValue(strong);
            return (
              <tr key={row}>
                <td>{row}</td><td>{meaning}</td><td>{mark}</td>
                <td>
                  <i className="feel-dot" style={{ background: `var(${wash})` }} />
                  <i className="feel-dot" style={{ background: `var(${strong})` }} />
                  <code>{wash}</code> <code>{w}</code> / <code>{strong}</code> <code>{s}</code>
                </td>
                <td>{contrastRatio(w, ink).toFixed(2)}:1 / {contrastRatio(s, ink).toFixed(2)}:1</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="rule-list">
        <li>The mark repeats the meaning, so colour is never the only signal. Ink text on every one of these shades is at least 4.5:1.</li>
        <li>Don't add colours outside these tokens.</li>
        <li><b>The gaze glow</b> (<code>--gaze-a</code> pink, <code>--gaze-b</code> lilac) is the one colour with no meaning. It only shows where you are looking, and fades out while you're on a target.</li>
      </ul>
    </div>
  );
}

export function Rules() {
  return (
    <Section id="rules" title="Rules"
      blurb="The two rules every Wink Wink, Nudge Nudge screen follows, from the README.">
      <h3>Fixed places</h3>
      <p className="note">A 3 × 3 grid has nine cells, numbered in reading order:</p>
      <FixedPlaces />
      <h3>Colour comes from the mood model, and only from it</h3>
      <ColourFromMoodModel />
    </Section>
  );
}
