// The Holo browser agent: screenshot → Holo picks a tool call → run it over CDP → repeat.
// Follows https://hub.hcompany.ai/agent-loop : function calling with tool_choice "required",
// thinking on, coordinates as integers in [0, 1000] of the screenshot, `answer` ends the run,
// only the last 3 screenshots kept in the history.
import { chat, providerFor } from "./llm.js";
import { Page } from "./cdp.js";
import { toPage, withOverlayHidden } from "./page.js";

const XY = (what = "target") => ({
  x: { type: "integer", description: `X of the ${what}, integer in [0, 1000] across the screenshot` },
  y: { type: "integer", description: `Y of the ${what}, integer in [0, 1000] down the screenshot` },
});
const fn = (name, description, properties, required) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const EL = { element: { type: "string", description: "Detailed description of the target UI element" } };

export const TOOLS = [
  fn("click", "Click at (x, y)", { ...EL, ...XY() }, ["element", "x", "y"]),
  fn("double_click", "Double-click at (x, y)", { ...EL, ...XY() }, ["element", "x", "y"]),
  fn("type_text", "Click the field at (x, y), then type text into it", {
    ...EL, ...XY("field"),
    text: { type: "string", description: "Text to type" },
    clear: { type: "boolean", description: "Select and delete the field's current text first" },
    press_enter: { type: "boolean", description: "Press Enter after typing" },
  }, ["element", "x", "y", "text"]),
  fn("select_option", "Choose an option in a dropdown (<select>) without opening it", {
    ...EL, ...XY("dropdown"),
    option: { type: "string", description: "Visible text of the option to choose" },
  }, ["element", "x", "y", "option"]),
  fn("press_key", "Press a key or combination, e.g. Enter, Tab, Escape, ArrowDown, Backspace, Control+a", { key: { type: "string" } }, ["key"]),
  fn("scroll", "Scroll the page or the element under (x, y)", {
    ...XY("point to scroll at"),
    direction: { type: "string", enum: ["up", "down", "left", "right"] },
    amount: { type: "number", description: "Screens to scroll, default 0.7" },
  }, ["x", "y", "direction"]),
  fn("drag", "Press at one point, move and release at another (drag and drop, chess moves, sliders)", {
    element: { type: "string", description: "What is being dragged and where to" },
    from_x: { type: "integer", description: "Start X in [0, 1000]" }, from_y: { type: "integer", description: "Start Y in [0, 1000]" },
    to_x: { type: "integer", description: "End X in [0, 1000]" }, to_y: { type: "integer", description: "End Y in [0, 1000]" },
  }, ["element", "from_x", "from_y", "to_x", "to_y"]),
  fn("navigate", "Open a URL in this tab", { url: { type: "string" } }, ["url"]),
  fn("go_back", "Go back to the previous page", {}, []),
  fn("wait", "Wait for the page to update", { seconds: { type: "number", description: "1 to 5" } }, ["seconds"]),
  fn("ask_user", "Ask the user a yes/no question and wait. Required before booking, buying, sending a message, submitting a form or anything that cannot be undone.", {
    question: { type: "string", description: "Short yes/no question, e.g. 'Send \"On my way\" to Sam?'" },
  }, ["question"]),
  fn("ask_choice", "Ask the user a clarifying question with 2-4 short answer options, and wait. Use it to gather missing details (dates, budget, preferences, which option) before acting. The user can also type a free answer.", {
    question: { type: "string", description: "One short question, e.g. 'Which dates are you staying?'" },
    options: { type: "array", items: { type: "string" }, description: "2 to 4 short likely answers, e.g. ['This weekend', 'Next week', 'Next month']" },
  }, ["question", "options"]),
  fn("answer", "Finish the task and report back to the user", { content: { type: "string", description: "One or two short sentences for the user" } }, ["content"]),
];

function systemPrompt({ profile }) {
  return [
    "You are Wink Wink, Nudge Nudge, a browser agent working for a person who controls the computer with their eyes only. They picked a task; you carry it out on the web page in front of you, step by step, like a careful human.",
    "Each turn you get a screenshot of the browser viewport. Call exactly one tool per turn. Coordinates are integers in [0, 1000] relative to the screenshot (0,0 = top-left, 1000,1000 = bottom-right). Aim at the centre of the element.",
    "Rules:",
    "- Do not rush. Before you act on a task that has open choices, gather the details first with ask_choice, one short question per turn: for example for a hotel ask about destination, dates, guests, budget, area and must-haves; for a message ask who and what tone; for a purchase ask size, colour or budget. Offer 2-4 likely options each time. Ask about 3 to 5 questions in total, skip anything the task, the profile or the page already answers, and never repeat a question. Then do the task using the answers. Skip questions only for trivial, fully specified tasks.",
    "- Close cookie banners and pop-ups that block the page (prefer Reject / Necessary only).",
    "- After typing into a search or autocomplete field, pick the suggestion that matches, or press Enter.",
    "- Let the user steer at every real fork. When the page shows several candidates that differ in ways a person would care about (flights, hotels, cars, products, search results, time slots, seats, fares), do not pick one yourself: read the top 2-4 of them and call ask_choice with a short label for each, e.g. 'Ryanair 07:10, £42', then continue with the one they choose. Do the same for ambiguous filters and sort orders. Booking a flight, for example, should go: route, dates, passengers, cabin, then a choice between the best flights, then a choice of fare, and only then stop before payment.",
    "- Never enter passwords, payment card details or one-time codes; never pay. If login or payment is needed, stop and say so with answer.",
    "- Shopping: you may add items to the basket and walk through checkout (basket, Checkout / Proceed to checkout, guest checkout, delivery choice, address from the user's profile) until the page asks for card details or shows the final Place order / Pay button. Stop there and tell the user the items, delivery and total. If a cookie banner, popup or upsell blocks the way, dismiss it. If a button is below the fold, scroll to it. If checkout is not reachable (empty basket, sign-in wall), say exactly why.",
    "- Before anything that books, buys, sends a message, posts, submits a form or deletes, call ask_user. If the user says no, stop with answer.",
    "- If something fails twice, try another way (scroll, a different button, navigate). If you are stuck, say so with answer.",
    "- When the task is done, call answer with a short, friendly summary of what you did and what is on screen now.",
    profile ? `The user's profile, to use for forms and messages (do not invent other personal data):\n${profile}` : "The user has not given a profile. If a form needs personal data you do not have, ask_user or stop.",
  ].join("\n");
}

/** Replace all but the last n screenshots with a text marker (keeps requests small and fast). */
function trimImages(messages, n = 3) {
  let seen = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user" || !Array.isArray(m.content)) continue;
    for (const c of m.content) {
      if (c.type !== "image_url") continue;
      if (++seen > n) { c.type = "text"; c.text = "[screenshot evicted]"; delete c.image_url; }
    }
  }
}

const describeCall = (name, a) => {
  switch (name) {
    case "click": return `Click ${a.element}`;
    case "double_click": return `Double-click ${a.element}`;
    case "type_text": return `Type "${a.text}"${a.element ? ` into ${a.element}` : ""}${a.press_enter ? " ⏎" : ""}`;
    case "select_option": return `Choose "${a.option}" in ${a.element}`;
    case "press_key": return `Press ${a.key}`;
    case "scroll": return `Scroll ${a.direction}`;
    case "drag": return `Drag ${a.element}`;
    case "navigate": return `Open ${a.url}`;
    case "go_back": return "Go back";
    case "wait": return `Wait ${a.seconds || 1}s`;
    case "ask_user": return `Ask: ${a.question}`;
    case "ask_choice": return `Ask: ${a.question}`;
    case "answer": return a.content;
    default: return name;
  }
};

/**
 * Runs one task. Callbacks:
 *   onEvent({ kind: "step"|"think"|"wait"|"tab", ... })  progress for the side panel
 *   confirm(question) → Promise<boolean>                    ask the user (buttons or a gaze blink)
 *   ask(question, options) → Promise<string|null>           clarifying question (option buttons, a gaze pick, or typed)
 * Resolves { ok, answer }. Abort with `signal`.
 */
export async function runAgent({ tabId, action, settings, signal, onEvent = () => {}, confirm, ask }) {
  let page = new Page(tabId);
  let stoppedByUser = false;
  page.onDetach = (reason) => { if (reason === "canceled_by_user") stoppedByUser = true; };
  let newTab = null;
  const onCreated = (t) => { if (t.openerTabId === page.tabId) newTab = t.id; };
  chrome.tabs.onCreated.addListener(onCreated);

  const status = (text, state = "running") => toPage("agent:status", { text, state }, page.tabId);
  const messages = [
    { role: "system", content: systemPrompt(settings) },
    { role: "user", content: `Task: ${action.task}${action.steps?.length ? `\nSuggested plan (adapt as needed):\n${action.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}` : ""}${action.questions?.length ? `\nBefore you act, ask the user these, one per turn with ask_choice and 2-4 sensible options each (skip any already answered):\n${action.questions.map((q) => `- ${q}`).join("\n")}` : ""}` },
  ];

  try {
    await page.attach();
    status(`Wink Wink, Nudge Nudge: ${action.title}`);
    for (let step = 1; step <= settings.maxSteps; step++) {
      if (signal.aborted || stoppedByUser) throw new DOMException("Stopped", "AbortError");

      // Observe (re-attach if the debugger dropped for any reason other than the user cancelling)
      if (!page.attached) await page.attach();
      const vp = await page.viewport();
      const shot = await withOverlayHidden(page.tabId, () => page.screenshot(1280));
      const tab = await chrome.tabs.get(page.tabId).catch(() => null);
      messages.push({ role: "user", content: [
        { type: "text", text: `<observation>\nStep ${step}. URL: ${tab?.url ?? "?"}\n` },
        { type: "image_url", image_url: { url: shot.url } },
        { type: "text", text: "\n</observation>" },
      ] });
      trimImages(messages, 3);

      // Think
      onEvent({ kind: "think", step });
      const choice = await chat(providerFor(settings, "agentModel"), {
        messages, tools: TOOLS, tool_choice: "required",
        temperature: 0.7, max_tokens: 4000,
        chat_template_kwargs: { enable_thinking: true },
      }, { signal, onWait: (s) => onEvent({ kind: "wait", seconds: s }) });
      const msg = choice.message || {};
      const calls = msg.tool_calls || [];
      messages.push({ role: "assistant", content: msg.content || "", tool_calls: calls });
      if (!calls.length) { messages.push({ role: "user", content: "Call one of the tools." }); continue; }

      // Act (one call per turn is the norm; run them in order if Holo sends more)
      for (const call of calls) {
        let args = {};
        try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* bad JSON: treated as missing args */ }
        const name = call.function.name;
        const label = describeCall(name, args);
        const ev = { kind: "step", step, name, args, label, thought: msg.reasoning || "" };
        onEvent({ ...ev, state: "doing" });
        if (name === "answer") {
          onEvent({ ...ev, state: "done" });
          status(args.content || "Done", "done");
          return { ok: true, answer: args.content || "Done." };
        }
        let result;
        try {
          result = await execute(page, name, args, vp, { confirm, ask, status });
        } catch (e) {
          if (e.name === "AbortError") throw e;
          result = `Error: ${e.message}`;
        }
        if (newTab) {
          const id = newTab; newTab = null;
          await page.detach();
          await chrome.tabs.update(id, { active: true });
          page = new Page(id); page.onDetach = (reason) => { if (reason === "canceled_by_user") stoppedByUser = true; };
          await page.attach();
          await page.settle(8000);
          result += " A new tab opened from that click; you are now in the new tab.";
          onEvent({ kind: "tab", tabId: id });
        }
        onEvent({ ...ev, state: result.startsWith("Error") ? "error" : "done", result });
        messages.push({ role: "tool", tool_call_id: call.id, content: result });
      }
    }
    status("Step limit reached", "error");
    return { ok: false, answer: `I took ${settings.maxSteps} steps and still was not done. Tap the action again to carry on from here.` };
  } catch (e) {
    if (e.name === "AbortError" || stoppedByUser) {
      status("Stopped", "error");
      return { ok: false, answer: "Stopped." };
    }
    status(e.message, "error");
    throw e;
  } finally {
    chrome.tabs.onCreated.removeListener(onCreated);
    await page.detach();
    setTimeout(() => toPage("agent:status", { state: null }, page.tabId), 4000);
  }
}

async function execute(page, name, a, vp, { confirm, ask, status }) {
  const px = (x) => Math.round((Math.max(0, Math.min(1000, x)) / 1000) * vp.w);
  const py = (y) => Math.round((Math.max(0, Math.min(1000, y)) / 1000) * vp.h);
  const cursor = (x, y, kind, label) => toPage("agent:cursor", { x, y, kind, label }, page.tabId);
  const glide = () => new Promise((r) => setTimeout(r, 480)); // let the ghost cursor arrive first
  switch (name) {
    case "click":
    case "double_click": {
      const x = px(a.x), y = py(a.y);
      cursor(x, y, "click", a.element); await glide();
      await page.click(x, y, { count: name === "double_click" ? 2 : 1 });
      await page.settle(3000);
      return `Clicked ${a.element} at (${a.x}, ${a.y}).`;
    }
    case "type_text": {
      const x = px(a.x), y = py(a.y);
      cursor(x, y, "type", `⌨ ${a.text}`); await glide();
      await page.click(x, y);
      if (a.clear) { await page.key("Control+a"); await page.key("Backspace"); }
      await page.type(String(a.text ?? ""));
      if (a.press_enter) { await page.key("Enter"); await page.settle(4000); } else await page.settle(800);
      return `Typed "${a.text}"${a.press_enter ? " and pressed Enter" : ""}.`;
    }
    case "select_option": {
      const x = px(a.x), y = py(a.y);
      cursor(x, y, "click", `▾ ${a.option}`); await glide();
      const r = await page.selectOption(x, y, a.option);
      if (!r.ok) return `Error: ${r.why}. If this is a custom (non-native) dropdown, click it open and click the option instead.`;
      await page.settle(800);
      return `Selected "${r.text}" in ${a.element}.`;
    }
    case "press_key":
      await page.key(a.key); await page.settle(1500);
      return `Pressed ${a.key}.`;
    case "scroll": {
      const x = px(a.x ?? 500), y = py(a.y ?? 500), amt = (a.amount || 0.7);
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[a.direction] || [0, 1];
      cursor(x, y, "scroll", `Scroll ${a.direction}`);
      await page.scroll(x, y, d[0] * amt * vp.w, d[1] * amt * vp.h);
      await page.settle(800);
      return `Scrolled ${a.direction}.`;
    }
    case "drag": {
      const x1 = px(a.from_x), y1 = py(a.from_y), x2 = px(a.to_x), y2 = py(a.to_y);
      cursor(x1, y1, "drag", a.element); await glide();
      cursor(x2, y2, "drag", a.element);
      await page.drag(x1, y1, x2, y2);
      await page.settle(1200);
      return `Dragged ${a.element}.`;
    }
    case "navigate": {
      let url = String(a.url || "");
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      status(`Opening ${new URL(url).hostname}`);
      await page.navigate(url);
      return `Opened ${url}.`;
    }
    case "go_back": await page.back(); return "Went back.";
    case "wait": await new Promise((r) => setTimeout(r, Math.min(5, Math.max(1, a.seconds || 1)) * 1000)); return "Waited.";
    case "ask_user": {
      status(`Waiting for you: ${a.question}`);
      const yes = await confirm(a.question);
      status("Working…");
      return yes ? "The user said YES. Go ahead." : "The user said NO. Do not do it; stop with answer.";
    }
    case "ask_choice": {
      const options = (Array.isArray(a.options) ? a.options : []).map(String).filter(Boolean).slice(0, 4);
      status(`Waiting for you: ${a.question}`);
      const reply = await ask(String(a.question || ""), options);
      status("Working…");
      return reply ? `The user answered: ${reply}` : "The user did not answer. Stop with answer.";
    }
    default: return `Error: unknown tool ${name}.`;
  }
}
