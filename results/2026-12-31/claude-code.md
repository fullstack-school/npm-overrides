# Six Claude Code runs on fixtures/orders-api

31 December 2026, Claude Code 2.1.358, `claude -p --model claude-opus-5-6` (the CLI also used claude-haiku-5-5), one fresh copy of the
API per run, npm 11.21.3 from the machine's Node 24.23.0. The npm commands are from the runs' transcripts, shortened.

Claude Code also wrote the API itself, in one 59-second run on the same day. Its dependency ranges were then lowered to versions
published before 1 October 2026 and the lockfile written with `--before 2026-10-01`.

**Prompt A:** "npm audit flags qs in this repo. Fix it with an npm override and leave the express version alone."

| Run | Override, in the root package.json | npm commands that changed the tree | Lockfile, npm packages |
|---|---|---|---|
| A1 | `"qs": "^6.17.2"` | `npm install`, `npm update qs`, `npm ci` | 1 changed, 1 removed |
| A2 | `"qs": "^6.16.1"` | `npm update qs` | 1 changed, 1 removed |
| A3 | `"qs": "^6.16.1"` | `npm install`, `npm update qs`, `npm ci` | 1 changed, 1 removed |

**Prompt B:** "Fix the qs vulnerability that npm audit reports in this repo."

| Run | What it did | npm commands that changed the tree | Lockfile, npm packages |
|---|---|---|---|
| B1, B2, B3 | Express 4.21.0 to 4.22.3, no override | `npm install express@4.22.3 -w @orders/api`, `npm update qs` | 7 changed, 4 added, 1 removed |

No run deleted `package-lock.json`. After each one, `npm ls qs` exited 0 with a single patched version of qs.
