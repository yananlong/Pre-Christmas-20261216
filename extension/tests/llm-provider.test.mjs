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

test("an legacy provider key stays the agent when both keys are present", () => {
  const s = { provider: "legacy-provider", hKey: "h-key", agentModel: "legacy-model-1", ...modal };
  assert.equal(hasProvider(s), true);
  assert.equal(providerFor(s, "agentModel").name, "legacy provider");
  assert.equal(providerFor(s, "agentModel").key, "h-key");
  assert.equal(agentLabel(s), "Agent");
});

test("a Modal API key supplements a missing legacy provider key", () => {
  const s = { provider: "legacy-provider", hKey: "", ...modal };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "suggestModel");
  assert.equal(p.name, "Modal");
  assert.equal(p.key, "wk-test.ws-test");
  assert.equal(p.model, "example-model");
  assert.equal(p.url, "https://glance.us-west.modal.direct/v1/chat/completions");
  assert.equal(agentLabel(s), "Modal");
});

test("selecting Modal uses it even when an legacy provider key is saved", () => {
  const s = { provider: "modal", hKey: "h-key", agentModel: "legacy-model-1", ...modal };
  assert.equal(providerFor(s, "agentModel").name, "Modal");
});

test("Modal is not ready without the API key", () => {
  const s = { provider: "modal", hKey: "", modalKey: "", modalUrl: modal.modalUrl, modalModel: modal.modalModel };
  assert.equal(hasProvider(s), false);
  assert.equal(providerFor(s, "agentModel").name, "Modal");
});
