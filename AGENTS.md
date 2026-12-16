<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Git Auto-Commit & Push Rule

- After completing any task that modifies, adds, or deletes files in this workspace, check `git status`, stage the task's changes, commit with a clear, concise message, and push to `origin main` (`git push origin main`).
- Never stage or commit secrets, API keys, personal access tokens, `.env*` files, or ignored build artifacts. Authentication for `https://github.com/Satyacoder-31/portex` is configured via Git Credential Manager—never embed tokens in remote URLs or repository files.
- Never force-push (`--force`). If `git push` is rejected or fails, report the error to the user.
