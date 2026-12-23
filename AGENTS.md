<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Git Workflow

- After completing any code or configuration task and confirming relevant checks pass (TypeScript, lint, tests, and build as applicable), automatically stage, commit with a concise conventional commit message, and push the changes to the `staging` branch (`git push origin staging`) without waiting for a separate prompt.
- Exceptions:
  - Do **not** edit, commit, or push when the user specifies planning/discussion only (e.g. `do not code yet`).
  - Do **not** push to `main` unless the user explicitly asks to merge/push to `main`.
  - Never commit secrets/env files (such as `.env`) or leave broken/failing checks on `staging`.
