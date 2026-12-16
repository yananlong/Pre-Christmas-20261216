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

test("a Modal API key replaces H Company even when that key is saved", () => {
  const s = { provider: "hcompany", hKey: "h-key", agentModel: "holo3-1-35b-a3b", ...modal };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "agentModel");
  assert.equal(p.name, "Modal");
  assert.equal(p.key, "wk-test.ws-test");
  assert.equal(p.model, "example-model");
  assert.equal(p.url, "https://glance.us-west.modal.direct/v1/chat/completions");
  assert.equal(agentLabel(s), "Modal");
});

test("H Company is used only when the Modal key is empty", () => {
  const s = { provider: "hcompany", hKey: "h-key", agentModel: "holo3-1-35b-a3b", suggestModel: "holo4-27b", modalKey: "  ", modalUrl: modal.modalUrl, modalModel: modal.modalModel };
  assert.equal(hasProvider(s), true);
  const p = providerFor(s, "suggestModel");
  assert.equal(p.name, "H Company");
  assert.equal(p.key, "h-key");
  assert.equal(p.model, "holo4-27b");
  assert.equal(agentLabel(s), "Holo");
});

test("a Modal key without an endpoint does not fall back to H Company", () => {
  const s = { provider: "hcompany", hKey: "h-key", modalKey: "wk-test.ws-test", modalUrl: "", modalModel: "" };
  assert.equal(hasProvider(s), false);
  assert.equal(providerFor(s, "agentModel").name, "Modal");
  assert.equal(providerFor(s, "agentModel").key, "wk-test.ws-test");
});
