// Vision model API (OpenAI-compatible chat completions).
export const VISION_API_URL = "https://api.hcompany.ai/v1/chat/completions";

export const MODELS = [
  { id: "holo3-1-35b-a3b", label: "35B-A3B v3.1 (free tier)" },
  { id: "holo4-35b-a3b", label: "35B-A3B v4 (fastest)" },
  { id: "holo4-27b", label: "27B v4 (most capable)" },
];

/** Pull the first JSON object out of a model reply (tolerates code fences / prose). */
export function parseJson(content) {
  if (!content) return null;
  const m = String(content).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
