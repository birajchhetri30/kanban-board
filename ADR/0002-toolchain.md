# 0002. Toolchain: NestJS 12, Node 26, TypeScript 6, Vitest, oxlint, ESM

- **Status:** Accepted
- **Date:** 2026-11-06
- **Phase:** 0

## Context

The capstone brief was written against the course monorepo: NestJS 10, Jest + ts-jest,
and ESLint. This repository is built from scratch, so we can pick versions freely. The
grading is about the eight non-negotiable requirements (coverage, logging, health,
metrics, Docker, CI…), not specific tool versions. Current generators (Nest CLI 12,
create-vite 9) scaffold a different default toolchain than the brief assumed.

## Decision

| Concern       | Choice                                | Notes                                                                           |
| ------------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| Runtime       | **Node 26 LTS** (`.nvmrc`, `engines`) | Docker images and CI use the same major                                         |
| Backend       | **NestJS 12**                         | Latest major; current docs and answers match the code                           |
| Language      | **TypeScript 6** in every package     | Nest's build needs 6; the client was moved off the TS 7 default for consistency |
| Modules       | **ESM** (`"type": "module"`)          | Relative imports end in `.js` (`import './app.module.js'`)                      |
| Tests         | **Vitest** everywhere                 | Replaces Jest; same `describe/it/expect` API, native to Vite, v8 coverage       |
| Lint          | **oxlint** everywhere                 | Root `.oxlintrc.json` base, extended per package (Node / browser + React)       |
| Format        | **Prettier** at the root              | Single quotes, trailing commas, 90 columns                                      |
| Type checking | Separate `typecheck` script           | Vitest strips types without checking them, so CI must run `tsc` separately      |

## Alternatives considered

| Option                     | Pros                                     | Cons                                                                          |
| -------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------- |
| NestJS 10 as in the brief  | Matches course material line by line     | Older generators, Node 26 compatibility quirks, docs no longer match          |
| Jest + ts-jest             | Matches the brief                        | ESM support in Jest is still awkward; would mean removing what Nest generates |
| ESLint                     | Largest plugin ecosystem, most tutorials | More config, slower; oxlint covers the rules we need (incl. React hooks)      |
| TypeScript 7 in the client | Much faster type checking                | Two compiler versions; shared types checked by both                           |

## Consequences

- One test runner and one linter across the monorepo: one set of commands to learn, one
  coverage format for the CI gate.
- **Passing tests do not prove the types are right.** This was found on day one, when a
  generated e2e test had a broken type import and still passed. `npm run typecheck` is
  a required CI step.
- ESM rules apply: imports need explicit `.js` extensions, and sub-path imports into
  packages without an `exports` map need the file extension too
  (`supertest/types.js`).
- Tutorials written for Jest/ESLint/CommonJS need small translations (`vi.fn()` instead
  of `jest.fn()`, `import` instead of `require`).
