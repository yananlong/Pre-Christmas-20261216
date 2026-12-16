import { test } from "node:test";
import assert from "node:assert/strict";
import { agentLabel, hasProvider, modalChatUrl, providerFor } from "../src/lib/llm.js";

const modal = {
  modalKey: "wk-test.ws-test",
  modalUrl: "https://glance.us-west.modal.direct",
  modalModel: "example-model",
};

test("modal endpoint URLs are pinned to https chat completions", () => {
  assert.equal(modalChatUrl("https://glance.us-west.modal.direct"), "https://glance.us-west.modal.direct/v1/chat/completions");
  assert.equal(modalChatUrl("https://glance.us-west.modal.direct/v1/"), "https://glance.us-west.modal.direct/v1/chat/completions");
  assert.equal(modalChatUrl("https://glance.us-west.modal.direct/v1/chat/completions"), "https://glance.us-west.modal.direct/v1/chat/completions");
  assert.equal(modalChatUrl("http://glance.us-west.modal.direct"), "");
  assert.equal(modalChatUrl("https://user:pass@glance.us-west.modal.direct"), "");
});

test("a Modal API key replaces legacy provider even when that key is saved", () => {
  const s = { provider: "legacy-provider", hKey: "h-key", agentModel: "legacy-model-1", ...modal };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "agentModel");
  assert.equal(p.name, "Modal");
  assert.equal(p.key, "wk-test.ws-test");
  assert.equal(p.model, "example-model");
  assert.equal(p.url, "https://glance.us-west.modal.direct/v1/chat/completions");
  assert.equal(agentLabel(s), "Modal");
});

test("legacy provider is used only when the Modal key is empty", () => {
  const s = { provider: "legacy-provider", hKey: "h-key", agentModel: "legacy-model-1", suggestModel: "legacy-model-3", modalKey: "  ", modalUrl: modal.modalUrl, modalModel: modal.modalModel };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "suggestModel");
  assert.equal(p.name, "legacy provider");
  assert.equal(p.key, "h-key");
  assert.equal(p.model, "legacy-model-3");
  assert.equal(agentLabel(s), "Agent");
});

test("a Modal key without an endpoint does not fall back to legacy provider", () => {
  const s = { provider: "legacy-provider", hKey: "h-key", modalKey: "wk-test.ws-test", modalUrl: "", modalModel: "" };
  assert.equal(hasProvider(s), false);
  assert.equal(providerFor(s, "agentModel").name, "Modal");
  assert.equal(providerFor(s, "agentModel").key, "wk-test.ws-test");
});
