/*
 * The agent interface EyeNavUI talks to. The demo uses createMockAgent(); the real one wraps the
 * vision model API ON A SERVER (the API key never reaches the browser) and returns the same shapes.
 *
 *   suggest(kind, { limit })  → Promise<Item[]>      kind: "actions" (Ask) | "topics" (Tell)
 *       Item = { id, label, detail? }   label: 1–3 words. detail: one short fact copied from the page.
 *       Ranked most-likely first. Return at most `limit` (3 on a 2 × 2, 8 on a 3 × 3).
 *   draft({ topicId, feeling })  → Promise<Draft>
 *       Draft = { before, word, after, text }   text = before + word + after.
 *       feeling is null (no feeling sentence: word = "") or a word from FAMILIES, used verbatim (lowercased).
 *       Facts only from the page. Never invent feelings, opinions or requests the user didn't choose.
 *   run(task, { onStep, signal })  → Promise<{ ok: boolean }>
 *       task = { kind: "action", item } | { kind: "send", text }
 *       onStep(steps): call with the full list each time it changes. Step = { label, state: "todo" | "doing" | "done" }.
 *       signal: AbortSignal — the user pressed Stop. Stop acting and resolve { ok: false }.
 *
 * Contract rules (from the brief): the agent proposes, the user chooses. Nothing is typed or
 * submitted until the user selects Do it / Send. Progress is always visible.
 */

// ---- demo page: the only facts the mock may use ------------------------------------------------
export const PAGE = {
  site: "Kettle & Home",
  order: "KH-48213",
  item: "Sage ceramic table lamp",
  due: "18 November",
  arrived: "25 November",
};

// Ask: actions the assistant can do on this page. `steps` are what the user sees while it works.
export const ACTIONS = [
  { id: "track", label: "Track order", detail: "KH-48213", steps: ["Open your orders", "Find KH-48213", "Show tracking"] },
  { id: "return", label: "Start a return", detail: "Table lamp", steps: ["Open KH-48213", "Choose the lamp", "Fill in the return form", "Submit"] },
  { id: "report", label: "Report damage", detail: "Table lamp", steps: ["Open KH-48213", "Choose Report a problem", "Pick Damaged item", "Submit"] },
  { id: "refund", label: "Ask for refund", detail: "KH-48213", steps: ["Open KH-48213", "Choose Refund", "Pick Damaged item", "Submit"] },
  { id: "replace", label: "Request replacement", detail: "Table lamp", steps: ["Open KH-48213", "Choose Replace item", "Fill in the form", "Submit"] },
  { id: "invoice", label: "Download invoice", detail: "KH-48213", steps: ["Open your orders", "Find KH-48213", "Download invoice"] },
  { id: "support", label: "Contact support", detail: "Kettle & Home", steps: ["Open Help", "Choose Contact us", "Fill in the form", "Send"] },
  // Not "Leave a review": the agent would have to write opinions in the user's name.
  { id: "label", label: "Get return label", detail: "Table lamp", steps: ["Open KH-48213", "Choose Return label", "Show the label"] },
];

// Tell: things to say to the site. A draft is facts + (optional) feeling sentence + ask.
// "{f}" marks the feeling word. Each `facts` entry is one wording; `variant` cycles through them.
export const TOPICS = [
  {
    id: "late", label: "Late delivery", detail: "7 days late",
    facts: [
      "My order KH-48213 was due on 18 November but arrived on 25 November.",
      "Order KH-48213 arrived on 25 November, a week after the 18 November date I was given.",
    ],
    feel: "I feel {f} about the delay.",
    ask: "Please explain what happened.",
  },
  {
    id: "damaged", label: "Damaged item", detail: "Table lamp",
    facts: [
      "The Sage ceramic table lamp from order KH-48213 arrived damaged.",
      "My table lamp from order KH-48213 was damaged when it arrived.",
    ],
    feel: "I feel {f} about this.",
    ask: "Please tell me how you will put it right.",
  },
  {
    id: "both", label: "Late and damaged", detail: "Both problems",
    facts: [
      "My order KH-48213 arrived on 25 November, a week late, and the Sage ceramic table lamp inside was damaged.",
    ],
    feel: "I feel {f} about both.",
    ask: "Please explain what happened and how you will put it right.",
  },
  {
    id: "refund", label: "Want a refund", detail: "KH-48213",
    facts: [
      "The Sage ceramic table lamp in my order KH-48213 arrived damaged on 25 November.",
      "My order KH-48213 arrived on 25 November and the lamp inside was damaged.",
    ],
    feel: "I feel {f} about this.",
    ask: "Please refund me for the lamp.",
  },
  {
    id: "replacement", label: "Want a replacement", detail: "Table lamp",
    facts: [
      "The Sage ceramic table lamp from order KH-48213 arrived damaged.",
    ],
    feel: "I feel {f} about the lamp.",
    ask: "Please send me a new lamp.",
  },
  {
    id: "why", label: "Ask what happened", detail: "7 days late",
    facts: [
      "Order KH-48213 was due on 18 November but arrived on 25 November.",
    ],
    feel: "I feel {f} about the wait.",
    ask: "Please tell me why my order was late.",
  },
  {
    id: "update", label: "Ask for an update", detail: "KH-48213",
    facts: [
      "My order KH-48213 arrived on 25 November and the lamp was damaged.",
    ],
    feel: "I feel {f} about my order.",
    ask: "Please tell me what happens next.",
  },
  {
    id: "thanks", label: "Say thank you", detail: "Kettle & Home",
    facts: [
      "My order KH-48213 from Kettle & Home arrived on 25 November.",
    ],
    feel: "I feel {f} about the delivery.",
    ask: "Thank you for bringing my lamp.",
  },
];

const wait = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Stopped", "AbortError")); }, { once: true });
});

/** Builds a draft from a topic's parts. Exported so tests and the real agent can share the shape. */
export function composeDraft(topic, feeling, variant = 0) {
  const facts = topic.facts[variant % topic.facts.length];
  if (!feeling) {
    const text = `${facts} ${topic.ask}`;
    return { before: text, word: "", after: "", text };
  }
  const [pre, post] = topic.feel.split("{f}");
  const word = feeling.toLowerCase();
  const before = `${facts} ${pre}`, after = `${post} ${topic.ask}`;
  return { before, word, after, text: before + word + after };
}

export function createMockAgent({ latency = 450, stepMs = 700 } = {}) {
  return {
    async suggest(kind, { limit }) {
      await wait(latency);
      const list = kind === "actions" ? ACTIONS : TOPICS;
      return list.slice(0, limit).map(({ id, label, detail }) => ({ id, label, detail }));
    },
    async draft({ topicId, feeling, variant = 0 }) {
      const topic = TOPICS.find((t) => t.id === topicId);
      return composeDraft(topic, feeling, variant);
    },
    async run(task, { onStep, signal }) {
      const labels = task.kind === "action"
        ? ACTIONS.find((a) => a.id === task.item.id)?.steps ?? ["Working"]
        : ["Open the contact form", "Type your message", "Submit"];
      const steps = labels.map((label) => ({ label, state: "todo" }));
      try {
        for (let i = 0; i < steps.length; i++) {
          steps[i].state = "doing"; onStep([...steps.map((s) => ({ ...s }))]);
          await wait(stepMs, signal);
          steps[i].state = "done"; onStep([...steps.map((s) => ({ ...s }))]);
        }
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },
  };
}
