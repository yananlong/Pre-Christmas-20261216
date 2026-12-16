// TEMPORARY: hard-coded API keys for the demo, used by the Chrome extension,
// the Android app and demo/fish-agent. Revoke every key below, then delete this
// file and its imports (grep for "temp-keys"). Keys typed into Settings, .env,
// mobile/.env.local and extension/src/lib/keys.local.js still take precedence.
export const TEMP_KEYS = {
  fishApiKey: "sk-fish-3kZtzzCAXlkDt0hKWFHsEeDxrLmk9CyGvDi8t6yqw1F4Znspq",
  fishAgentId: "c1db212b4a464d8ab90253dec9908f39",
  vision: "hk-1c11674f230ee14bde56698682eb3ab269c98623c8680515", // vision model
  mistralKey: "mstrl_daFtIHkimHivIfyaJwTDkhfvhjPhkYhM_1HMluX", // Mistral Voxtral (extension voice)
  // Modal proxy token (token id + "." + secret). A Modal key replaces the vision model key, so it is only
  // applied once modalUrl and modalModel are filled in too; until then the vision model runs.
  modalKey: "wk-arzc79A0IQjJsEQPGAvVFp.ws-ZDpallp79PxBm3SV7jwzk7",
  modalUrl: "",
  modalModel: "",
};

/** Modal settings, or {} while the endpoint URL or model name is missing. */
export function tempModal() {
  const { modalKey, modalUrl, modalModel } = TEMP_KEYS;
  return modalKey && modalUrl && modalModel ? { modalKey, modalUrl, modalModel } : {};
}
