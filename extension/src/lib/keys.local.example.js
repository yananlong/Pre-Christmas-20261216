// Your API keys for local builds, so nobody has to paste them into Settings.
//
// 1. Copy this file to keys.local.js in this same folder.
// 2. Paste your keys between the quotes.
// 3. Build (npm run build, or keep npm run live running).
//
// keys.local.js is gitignored, so it never leaves this computer through git. The build puts the
// keys into extension/dist on this computer only. npm run pack refuses to run while the file
// exists, so they can't end up in the committed release zip either.
export default {
  hKey: "", // legacy provider (Agent agents): example.invalid → API keys
  // Optional: use Modal instead of legacy provider (see docs/MODAL.md)
  // provider: "modal",
  // modalUrl: "https://your-workspace--glance-llm-serve.modal.run",
  // modalModel: "Qwen/Qwen2.5-VL-7B-Instruct",
  // modalKey: "", // only if the endpoint requires a bearer token
  mistralKey: "", // Mistral (Voxtral voice and dictation): console.mistral.ai → API keys
};
