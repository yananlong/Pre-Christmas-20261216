// legacy provider Models API (OpenAI-compatible), same endpoint as drafts/demo.py.
// Docs: https://example.invalid
// Retired provider: no remote endpoint is configured.
export const API_URL = "";

export const MODELS = [
  { id: "legacy-model-1", label: "Legacy model 1 (retired)" },
  { id: "legacy-model-2", label: "Legacy model 2 (retired)" },
  { id: "legacy-model-3", label: "Legacy model 3 (retired)" },
];

/** Pull the first JSON object out of a model reply (tolerates code fences / prose). */
export function parseJson(content) {
  if (!content) return null;
  const m = String(content).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
