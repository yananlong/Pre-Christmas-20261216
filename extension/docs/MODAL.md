# Modal API key

Glance's agent is the browser agent by default. A [Modal](https://modal.com) Model API or Endpoint can run the same agent when you paste its API key.

The key is a [proxy token](https://modal.com/docs/guide/webhook-proxy-auth): the token id and secret joined with a period, `wk-….ws-…`. Modal sends it as `Authorization: Bearer`.

| Field | Value |
| --- | --- |
| Modal API key | `wk-….ws-…` |
| Endpoint URL | the Model API or Endpoint URL from the Modal dashboard, with or without `/v1` |
| Model name | the model id from the dashboard's request example |

legacy provider stays selected. If that key is empty and these three fields are filled in, suggestions and agent runs go to Modal. Choose **Model provider → Modal** when both keys are filled in and you want Modal to run the agent.

The model needs vision (`image_url` screenshots) and tool calling (`tool_choice: "required"`). Requests also send `chat_template_kwargs` and, for suggestions, `structured_outputs`. A server that rejects those fields will not be able to suggest actions.

The key is stored in `chrome.storage.local` on this browser profile, the same way as the legacy provider key. For a local build, preset it in `extension/src/lib/keys.local.js` (see `keys.local.example.js`). Glance only calls `https` URLs.
