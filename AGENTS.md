<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Production environment guardrails

Before any Production audit or operation, verify the target without printing or persisting credentials.

Production identifiers:

- Neon project: `noisy-bread-02266215`
- Neon branch: `br-wandering-bar-b2gbmfn4`
- Neon endpoint: `ep-broad-poetry-b2ovrg44`
- Database: `neondb`
- Workspace: `klique-os`
- Clerk frontend API: `clerk.klique.ch`

Local configuration uses a Neon development branch and a Clerk test instance. Never treat local Neon or Clerk data as Production evidence.

For every Production audit or operation:

1. Verify the Neon project, branch, endpoint, database, and workspace before querying.
2. Verify that Clerk resolves to `clerk.klique.ch`.
3. Stop if any target differs from the Production identifiers above.
4. Never print, commit, persist, or include secrets in reports or logs.
