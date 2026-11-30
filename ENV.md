Environment Configuration
=========================

Netlify Functions
-----------------

Required for feedback mailer:
- FEEDBACK_EMAIL: Gmail address used to send/receive feedback
- FEEDBACK_PASS: App password for the Gmail account (not your login password)

Optional security:
- ALLOWED_ORIGINS: Comma‑separated list of allowed origins for CORS, e.g.
  - `https://ez-quiz.app,https://staging.ez-quiz.app`
  - Leave empty to allow all origins (not recommended).
  - Applied to both quiz generation and feedback mailer functions.
- GENERATE_LIMIT: Per-IP request cap for `generate-quiz` (default `60`).
- GENERATE_WINDOW_MS: Sliding window size in milliseconds for the rate limiter (default `900000`, i.e. 15 minutes).
  - `Retry-After` responses are derived from this window; shorten it to offer quicker retries.
- GENERATE_BEARER_TOKEN: Optional shared secret required in the `Authorization: Bearer <token>` header for quiz generation.
  - Combine with Netlify redirects or an API gateway to keep the token private in zero-trust setups.
  - Async job start returns a separate per-job worker capability for the browser beacon; the shared bearer token is never exposed to client code.
- EZQ_PLUGIN_WIDGET_ORIGIN: Public HTTPS origin assigned to the ChatGPT plugin UI.
  - Defaults to `https://ez-quiz.app`.
  - Keep this stable after submission because OpenAI treats the widget resource URI and origin as reviewable security metadata.
  - The current widget is self-contained and does not make API or image requests from its sandbox.

AI Generation providers (optional):
- AI_PROVIDER: `gemini`, `openai`, or `echo`
- GEMINI_API_KEY: Google Generative AI key
- GEMINI_MODEL: optional Gemini model override; defaults to `gemini-3.5-flash-lite` when no model is selected in the request. Remove or replace any override pointing to a retired model.
- OPENAI_API_KEY: OpenAI API key
- OPENAI_MODEL: e.g. `gpt-4o-mini`

Async generation jobs (optional):
- ASYNC_GENERATION_STORE: `file` or `blobs`
  - Defaults to file storage for tests/local development and Netlify Blobs when deployed on Netlify.
  - Do not force file storage in production because function filesystems are not durable across invocations.
- ASYNC_GENERATION_JOB_TTL_MS: job lifetime in milliseconds
  - Defaults to 2 hours and is clamped between 5 minutes and 24 hours.
- ASYNC_GENERATION_JOB_DIR: local directory used only by the file adapter
  - Defaults to `.netlify/async-generation-jobs` during Netlify Dev.

Provider smoke note:
- `Ez-Quiz-Dev` is the active development repo, but the linked Netlify project/env is tied to `Ez-Quiz-App`.
- Normal `netlify dev` may inject App-linked env while running Dev-repo code.
- Netlify AI Gateway can inject internal `GEMINI_API_KEY`/`OPENAI_API_KEY` values that override local `.env`; the current function code expects direct provider keys.
- AI feature disabling is team-level in Netlify and affects all team projects.
- To verify local direct-provider wiring from this repo, use local `.env` with `netlify dev --offline`; then confirm the App-linked Netlify env before promotion.

Notes
- Update Netlify env vars under Site Settings → Environment.
- After changing env vars, trigger a redeploy.

Local Dev Tools
---------------
- EZQ_DEV_TOOLS_DIR: path to ezq-dev-tools (default: ../ezq-dev-tools)
- EZQ_APP_DIR: path to this repo when running tools (default: repo root)

Usage:
- `./scripts/ezq-head.sh run quick`
- `EZQ_DEV_TOOLS_DIR=/home/arch-bean/Projects/ezq-dev-tools ./scripts/ezq-head.sh run quick`
