# Decisions

Short log of non-obvious choices and why. Newest at the bottom.

## Stack and workflow

- **Backend in TypeScript with NestJS**, matching the Next.js + TypeScript frontend so one language covers the stack.
- **Free tiers only** (Neon, Render, Vercel, Gemini). AI coding workflow uses Cline with Gemini, plan first, one small task per commit.
- **Feature folders**: each feature has its own module, controller, service, DTOs, and tests under `src/<feature>/`. Shared code is in `src/common/`.

## Database

- **Prisma 7 with `@prisma/adapter-pg` and `pg`**: the app is a long-lived Node server, so the standard TCP driver fits better than Neon's serverless driver, and it's portable to any Postgres.
- **Two connection strings**: the pooled URL (`DATABASE_URL`) for the running app, and the direct URL (`DATABASE_URL_DIRECT`) for migrations, because migrations don't work reliably through the pooler.
- **`Chunk.embedding` is a required `Unsupported("vector(768)")` column.** Prisma Client can't create or update chunks, so chunk inserts and similarity search use raw SQL in one repository. A required column means no chunk can exist without an embedding.
- **Embedding size is 768.** The embedding call must request 768 dimensions.
- **`chunks.userId` is denormalized** so similarity searches filter by owner without a join.
- **HNSW index (cosine) is added by hand in the migration SQL.** Prisma can't express it, so future `migrate dev` runs may flag it as drift. Never reset; remove any generated `DROP INDEX` line instead.

## Auth

- **Access tokens only (1h expiry)**, no refresh tokens, to keep the demo scope small.
- **Passwords hashed with argon2.**
- **Generic login errors**, plus a dummy hash check for unknown emails, to avoid user enumeration.
- **JWT payload holds only the user id (`sub`)**, so no personal data is exposed if a token leaks, and user details are looked up from the database when needed.
- **Tokens are verified with HS256 only.**
- **The app refuses to start without `JWT_SECRET`**, so a missing secret fails at startup instead of producing unsigned or weak tokens.
- **`JWT_EXPIRES_IN` must be a value like `15m`, `1h`, or `7d`**; other formats cause a 500 at login.
- **Global validation rejects unknown fields** (`whitelist` and `forbidNonWhitelisted`), so clients can't send extra properties. The config lives in one shared `setupApp()` used by both `main.ts` and the e2e tests, so tests cover the real validation.
- **Signup and login are rate-limited to 10 requests per minute per IP** to slow brute-force attempts. Tests override the limit.
- **Protected routes use `@UseGuards(JwtAuthGuard)`**. For documents and chat, put it on the controller class so a route can't be left unprotected by mistake.

## Before deploying

- Set Nest's `trust proxy`, or the rate limiter will see Render's proxy IP for every request.

## Documents and ingestion

- **Uploads are processed in memory and ingested in a background job inside the Nest process**, so no files are stored (Render's free disk is ephemeral) and no queue service is needed; interrupted jobs are marked FAILED on startup.
