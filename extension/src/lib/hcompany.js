// H Company Models API (OpenAI-compatible), same endpoint as drafts/demo.py.
// Docs: https://hub.hcompany.ai/models-api/build-an-agent/function-calling
export const API_URL = "https://api.hcompany.ai/v1/chat/completions";

export const MODELS = [
  { id: "holo3-1-35b-a3b", label: "Holo3.1 35B-A3B (free tier)" },
  { id: "holo4-35b-a3b", label: "Holo4 35B-A3B (fastest)" },
  { id: "holo4-27b", label: "Holo4 27B (most capable)" },
];

/** Pull the first JSON object out of a model reply (tolerates code fences / prose). */
export function parseJson(content) {
  if (!content) return null;
  const m = String(content).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
