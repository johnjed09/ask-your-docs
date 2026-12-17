# AGENTS.md

## Project

Ask Your Docs

A RAG app with Next.js, NestJS, PostgreSQL/pgvector on Neon, and Gemini.

## Stack

- TypeScript frontend: Next.js
- TypeScript backend: NestJS
- Backend ESM (`"type": "module"`); relative imports end in `.js`
- Database: Prisma 7 with PostgreSQL/pgvector on Neon
- AI: Gemini API
- Free tiers only; do not add paid services or dependencies
- Test runner: Vitest
- Linter: type-aware oxlint
- Formatter: Prettier

## Commands

- Working directory: `apps/backend`
- Package manager: npm
- Install: `npm install`
- Dev start: `npm run start:dev`
- Build: `npm run build`
- Lint: `npm run lint`
- Format: `npm run format`
- Unit tests: `npm test`
- E2E tests: `npm run test:e2e`
- Prisma generate: `npm run postinstall`

## Structure

- Put feature code in `src/<feature>/`
- Give each feature its own module, controller, service, DTOs, and service spec
- Register each feature module in `app.module.ts`
- Use the Nest CLI for new features; extend an existing feature folder when one exists
- Put shared code in `src/common/`
- Put database access in `src/database/`
- Keep feature files out of `src/` root; only `main.ts` and `app.module.ts` live there
- Keep controllers HTTP-only; put business logic in services

## Rules

- Never read, print, edit, move, or copy `.env` files; use `.env.example` for variable names
- Never put secrets in code or commits
- Do one task at a time; stop and summarize after each task
- Prefer the simplest approach; do not add libraries without asking
- Validate input with DTOs using class-validator
- Add or update a test for every new service
- Use `vi.fn()` and `vi.spyOn()` for mocks
- Never run `git push`, `git reset`, or delete files without asking
- After each task, list changed files and how to verify
- Scaffold directly into the target folder
- Tell the user before and after creating a temporary folder
- Never leave scratch or temporary files in the repository
- Before deleting anything, list exactly what will be deleted and wait for approval
- Never run `rm -rf` outside the repository
- Never reset the database
- Keep hand-written HNSW migration SQL
- Remove generated `DROP INDEX` lines from migration diffs
- Answer follow-up questions in 1-3 short sentences without a code recap unless asked
- Always flag risks, errors, or uncertainty
- Use `git --no-pager` for every git command
- Never run terminal commands that wait for input

## Docs

- Read `DECISIONS.md` before changing the database, auth, or ingestion; do not undo choices recorded there