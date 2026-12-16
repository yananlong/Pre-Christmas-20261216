# Modal API key

A [Modal](https://modal.com) Model API or Endpoint replaces the browser agent when you paste its API key in Settings.

The key is a [proxy token](https://modal.com/docs/guide/webhook-proxy-auth): the token id and secret joined with a period, `wk-….ws-…`. Modal sends it as `Authorization: Bearer`.

| Field | Value |
| --- | --- |
| Modal API key | `wk-….ws-…` |
| Endpoint URL | the Model API or Endpoint URL from the Modal dashboard, with or without `/v1` |
| Model name | the model id from the dashboard's request example |

Saving a Modal API key sends suggestions and agent runs to that endpoint instead of legacy provider, even if an legacy provider key is also saved. Clear the Modal key to use legacy provider again. The endpoint URL and model name are required with the key.

The model needs vision (`image_url` screenshots) and tool calling (`tool_choice: "required"`). Requests also send `chat_template_kwargs` and, for suggestions, `structured_outputs`. A server that rejects those fields will not be able to suggest actions.

The key is stored in `chrome.storage.local` on this browser profile, the same way as the legacy provider key. For a local build, preset it in `extension/src/lib/keys.local.js` (see `keys.local.example.js`). Wink Wink, Nudge Nudge only calls `https` URLs.
