import { test } from "node:test";
import assert from "node:assert/strict";
import { agentLabel, hasProvider, modalChatUrl, providerFor } from "../src/lib/llm.js";

const modal = {
  modalKey: "wk-test.ws-test",
  modalUrl: "https://eyenav.us-west.modal.direct",
  modalModel: "example-model",
};

test("modal endpoint URLs are pinned to https chat completions", () => {
  assert.equal(modalChatUrl("https://eyenav.us-west.modal.direct"), "https://eyenav.us-west.modal.direct/v1/chat/completions");
  assert.equal(modalChatUrl("https://eyenav.us-west.modal.direct/v1/"), "https://eyenav.us-west.modal.direct/v1/chat/completions");
  assert.equal(modalChatUrl("https://eyenav.us-west.modal.direct/v1/chat/completions"), "https://eyenav.us-west.modal.direct/v1/chat/completions");
  assert.equal(modalChatUrl("http://eyenav.us-west.modal.direct"), "");
  assert.equal(modalChatUrl("https://user:pass@eyenav.us-west.modal.direct"), "");
});

test("a Modal API key replaces the vision model even when that key is saved", () => {
  const s = { provider: "vision", hKey: "h-key", agentModel: "holo3-1-35b-a3b", ...modal };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "agentModel");
  assert.equal(p.name, "Modal");
  assert.equal(p.key, "wk-test.ws-test");
  assert.equal(p.model, "example-model");
  assert.equal(p.url, "https://eyenav.us-west.modal.direct/v1/chat/completions");
  assert.equal(agentLabel(s), "Modal");
});

test("The vision model is used only when the Modal key is empty", () => {
  const s = { provider: "vision", hKey: "h-key", agentModel: "holo3-1-35b-a3b", suggestModel: "holo4-27b", modalKey: "  ", modalUrl: modal.modalUrl, modalModel: modal.modalModel };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "suggestModel");
  assert.equal(p.name, "Vision model");
  assert.equal(p.key, "h-key");
  assert.equal(p.model, "holo4-27b");
  assert.equal(agentLabel(s), "Vision model");
});

test("a Modal key without an endpoint does not fall back to the vision model", () => {
  const s = { provider: "vision", hKey: "h-key", modalKey: "wk-test.ws-test", modalUrl: "", modalModel: "" };
  assert.equal(hasProvider(s), false);
  assert.equal(providerFor(s, "agentModel").name, "Modal");
  assert.equal(providerFor(s, "agentModel").key, "wk-test.ws-test");
});
