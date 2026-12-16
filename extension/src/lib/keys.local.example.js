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
  // Modal supplements legacy provider when hKey is empty. See extension/docs/MODAL.md.
  // provider: "modal", // set this to prefer Modal even when hKey is filled in
  // modalKey: "", // proxy token: wk-….ws-…
  // modalUrl: "", // https://your-model.us-west.modal.direct
  // modalModel: "",
  mistralKey: "", // Mistral (Voxtral voice and dictation): console.mistral.ai → API keys
};
