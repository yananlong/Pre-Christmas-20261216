For the LLM purpose:

1. React - frontend
2. Vite, and Tailwind CSS for styling.
3. Locally using a hosted vision model (cloud compute) for computer vision. We have the API key.
4. Voxtral - use the text to speech API to read out the text, convert speech to text.
5. Zendesk - when the CV/eye-tracking layer detects a friction point (e.g. booking form, checkout), file a ticket via the Zendesk REST API (`drafts/zendesk.py`). Credentials live in `.env` (`ZENDESK_SUBDOMAIN`, `ZENDESK_EMAIL`, `ZENDESK_API_TOKEN`). Call it from a backend, never directly from the React frontend, so credentials stay off the client.
