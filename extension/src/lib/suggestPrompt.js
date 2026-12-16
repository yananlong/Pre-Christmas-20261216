// The prompt and schema the vision model uses to propose the 4 / 9 actions for one page. Pure (no chrome.* calls),
// so tests/suggest-pages.mjs runs the exact same prompt against real screenshots.

export const SCHEMA = (n) => ({
  type: "object",
  properties: {
    // Asked first, so the model decides what this page is before it proposes anything.
    page: {
      type: "object",
      properties: {
        kind: { type: "string", description: "e.g. home, search results, product / listing detail, article, form, checkout, sign-in, chat, game, settings, error" },
        purpose: { type: "string", description: "One sentence: what the user can get done on this exact page right now" },
      },
      required: ["kind", "purpose"],
    },
    actions: {
      type: "array", minItems: n, maxItems: n,
      items: {
        type: "object",
        properties: {
          emoji: { type: "string", description: "2 or 3 expressive emojis that capture the goal, e.g. \"🏨🌙\"" },
          title: { type: "string", description: "2-4 words naming the outcome; never starts with Click" },
          detail: { type: "string", description: "2-5 words of context copied from the page (a name, place, price, date), with one fitting emoji at the end" },
          anchor: { type: "string", description: "The visible text of the on-screen element this task starts from" },
          task: { type: "string", description: "Full instruction for a browser agent, concrete and achievable from this page" },
          steps: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 6, description: "Planned UI steps, 3-7 words each" },
          questions: { type: "array", items: { type: "string" }, maxItems: 4, description: "Short clarifying questions to ask the user before acting (dates, budget, who, which one). Empty for simple one-step tasks." },
        },
        required: ["emoji", "title", "detail", "anchor", "task", "steps", "questions"],
      },
    },
  },
  required: ["page", "actions"],
});

/**
 * info: { title, url, headings[], controls[], fields[], text } from the page overlay's describe().
 * ideas: preset actions for this site (hints only). profile: the user's About me text.
 */
export function buildSuggestPrompt({ info, n, ideas = [], profile = "" }) {
  return [
    `You design the action menu of an eye-controlled browser assistant for people who cannot use a mouse or keyboard. They pick one of ${n} tiles with their eyes, and a browser agent does the whole job for them.`,
    `Look at the screenshot. Decide what kind of page this is and what a person here most likely wants. Then propose exactly ${n} GOALS for this page as it is now. They must all be different and doable from here; if the page is rich, vary them (read, search, filter, compare, act, navigate).`,
    [
      `What a good tile is:`,
      `- An outcome the person wants, not a single click. The agent will do all the clicking. Good: "Find a hotel in Paris for this weekend, sort by rating". Bad: "Click the Select dates button".`,
      `- Specific to this page, using its real names, places, items, prices and dates. Good: "Summarise the History section". Bad: "Read the article".`,
      `- A form is ONE tile that fills the whole form from the profile and asks before submitting. Never one tile per field.`,
      `- An article or document: summarise it, find a key fact, read a section aloud, open the most relevant related page.`,
      `- Search results: open the best result, refine or filter, compare the top few and tell me.`,
      `- A detail page (item, hotel, product, video): get the key facts, act on it (stopping before payment), find alternatives.`,
      `- A shop or product page: find the product, compare the top few, add to basket, and get as far as checkout (stopping before payment). A basket page: go to checkout and read back items, delivery and total.`,
      `- A game: start a game, make a move, solve the puzzle on screen.`,
      `- At most ONE tile for a cookie or consent banner ("Reject non-essential cookies"), and at most ONE plain navigation tile (back, home or a menu section). Everything else must be real goals.`,
      `- Leave out site-admin and power-user actions: editing a wiki, viewing source, page information, history, settings, privacy settings, language switches, help pages.`,
      `- No two tiles with the same goal.`,
      `- Only use controls you can actually see. Never invent buttons or features. If this page honestly supports fewer than ${n} goals, fill the remaining tiles with: "Describe this page", "Scroll down and tell me what is there", "Go back".`,
    ].join("\n"),
    [
      `Fields:`,
      `- emoji: 2-3 fitting emojis, playful and specific to the goal.`,
      `- title: 2-4 words, an outcome ("Summarise History", "Cheapest flight to Paris"). Never starts with "Click".`,
      `- detail: 2-5 words of context from the page. Do not repeat the title or task.`,
      `- anchor: visible text of the element where the task starts.`,
      `- task: one or two sentences for the agent, the whole job end to end. If the answer is information, end with "and tell me".`,
      `- steps: 2-6 short planned UI steps.`,
      `- questions: for open-ended goals (booking, buying, searching, messaging, forms) 2-4 short questions the agent should ask first, e.g. "Which dates?", "What budget?". Empty for simple tasks like going back or scrolling.`,
    ].join("\n"),
    `Safety: never pay, delete data, change account or security settings, or type passwords or card details. Before anything that books, buys, sends, posts or submits, the task must say "ask me before" that step. Sign-in walls: offer browsing that needs no account.`,
    `Page title: ${info.title || ""}\nURL: ${info.url || ""}`,
    info.headings?.length ? `Headings: ${info.headings.join(" | ")}` : "",
    info.controls?.length ? `Visible controls: ${info.controls.join(" | ")}` : "",
    info.fields?.length ? `Visible form fields: ${info.fields.join(" | ")}` : "",
    info.text ? `Visible text (start): ${info.text.slice(0, 1200)}` : "",
    profile ? `The user's profile (for forms and messages): ${profile}` : "",
    ideas.length ? `Ideas that sometimes fit this site. Use one only if this page supports it:\n${ideas.map((p) => `- ${p.title}: ${p.task}`).join("\n")}` : "",
    `Reply with JSON only.`,
  ].filter(Boolean).join("\n\n");
}

const BANNED = /\b(pay now|enter (your )?(card|password)|delete (my|the) account|confirm payment|view (the )?(page )?source|page information|edit (this|the) (article|page))\b/i;

const norm = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const FALLBACK = [
  { emoji: "🧭", title: "Describe this page", detail: "What's here", anchor: "", task: "Look at this page and tell me in two short sentences what it is and the most useful thing I can do here.", steps: ["Read the page", "Answer"] },
  { emoji: "⬇️", title: "What's further down", detail: "Scroll and tell me", anchor: "", task: "Scroll down one screen and tell me what new content appeared.", steps: ["Scroll", "Describe"] },
  { emoji: "⬅️", title: "Go back", detail: "Previous page", anchor: "", task: "Go back to the previous page.", steps: ["Go back"] },
];

/** True when the anchor's words appear in what the page really shows (DOM text, controls, headings, fields). */
export function grounded(anchor, info) {
  const a = norm(anchor);
  if (!a || !info) return true; // canvas / image-only content: trust the screenshot
  const hay = norm([info.title, info.text, ...(info.headings || []), ...(info.controls || []), ...(info.fields || [])].join(" "));
  if (hay.includes(a)) return true;
  const words = a.split(" ").filter((w) => w.length > 2);
  return words.length > 0 && words.filter((w) => hay.includes(w)).length / words.length >= 0.6;
}

/**
 * Clean the model's JSON into tiles. Drops duplicates, unsafe tasks and (when `info` is given) tiles whose
 * anchor is not on the page, then pads with honest generic tiles. Returns { page, actions, dropped }.
 */
export function parseSuggestions(content, n, info = null) {
  let j = {};
  try { j = JSON.parse(content || "{}"); } catch { const m = String(content || "").match(/\{[\s\S]*\}/); if (m) try { j = JSON.parse(m[0]); } catch { /* bad JSON */ } }
  const seen = new Set();
  const actions = (j.actions || [])
    .filter((a) => a && a.title && a.task && !BANNED.test(a.task))
    .filter((a) => { const k = String(a.title).toLowerCase().replace(/\W+/g, " ").trim(); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((a) => ({
      emoji: a.emoji || "✨", title: String(a.title).slice(0, 40), detail: String(a.detail || "").slice(0, 48),
      anchor: String(a.anchor || "").slice(0, 80), task: String(a.task), steps: (a.steps || []).slice(0, 6).map(String), questions: (a.questions || []).slice(0, 4).map(String),
    }));
  // Rules the model sometimes breaks, enforced here: one cookie / consent tile at most, and no piling several
  // tiles onto the same anchor (that is how it invents goals on sparse pages).
  const COOKIE = /cookie|consent|privacy settings/i;
  let cookie = false; const per = new Map();
  const ok = actions.filter((a) => {
    if (!grounded(a.anchor, info)) return false;
    if (COOKIE.test(`${a.title} ${a.anchor}`)) { if (cookie) return false; cookie = true; }
    const k = norm(a.anchor); if (k) { per.set(k, (per.get(k) || 0) + 1); if (per.get(k) > 2) return false; }
    return true;
  });
  const dropped = actions.filter((a) => !ok.includes(a)).map((a) => a.title);
  const list = ok.slice(0, n);
  for (const f of FALLBACK) { if (list.length >= n) break; if (!list.some((a) => norm(a.title) === norm(f.title))) list.push(f); }
  return { page: j.page || null, actions: list, dropped };
}
