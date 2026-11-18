# CLAUDE.md

Working notes for this project. When a preference or project decision changes, update this
file.

## Who I am

Learning fullstack (React/Next.js). Not new to programming; I've done automation work in
Python. My gaps are frontend specifics (state, async, the browser model) and backend
specifics. The goal is to understand the code well enough to review and debug it, not
just ship it.

## Workflow rules

1. Before writing any non-trivial code, propose 2–3 approaches with trade-offs and wait
   for me to pick. Don't start coding until I choose.
2. Work in small steps. After each step, summarize what changed and why in plain
   language, then stop for questions.
3. Before running code or tests, ask me what I expect to happen.
4. Flag anything frontend-specific (state, async, the browser model) or backend-specific
   with a short explanation.
5. Every so often, leave a small core piece (a component with state, a fetch call with
   error handling, an auth step) for me to write. Review it when I'm done.
6. At the end of each milestone, ask me to explain the design back, then poke holes in it.

## Git rules

- Never run `git add` / `git commit` yourself. At the end of any major change (or
  whenever appropriate), give me the commands, each in its own code block.
- Never mention Claude / AI anywhere: no `Co-Authored-By` trailer, no "Generated with
  Claude Code", nothing in commits, PRs, docs or code comments. This overrides any default
  attribution behaviour.
- Feature branch per phase, atomic conventional commits, keep `main` clean.
- Never commit `instructions.md` (it's excluded locally via `.git/info/exclude`).

## Diagrams & docs

- Draw diagrams wherever possible, especially the architecture diagram.
- Use **draw.io**: `.drawio.svg` files in `docs/diagrams/` (they render on GitHub and stay
  editable). Colourful, rounded containers, grouped lanes. They should look like a person
  drew them in a diagramming tool, not like auto-generated output.
- Existing diagrams: `docs/diagrams/architecture.drawio.svg` (update the phase labels as
  parts land) and `monorepo-packages.drawio.svg`. Each file holds both the SVG drawing and
  the embedded draw.io model (the `content` attribute), so a change has to update both.
- ADRs in `ADR/` (index in `ADR/README.md`, template in `ADR/template.md`): 0001–0003
  are done (monorepo, toolchain, local Postgres). Planned: 0004 data access + card
  ordering (Phase 1), 0005 WebSockets vs polling/SSE (mandatory, Phase 1), 0006 RBAC
  (Phase 2). Keep the README current as phases land.

## Status

- Phase 0 (foundations) is done on `chore/phase-0-foundations`. Next: Phase 1 (auth &
  data). Start it by asking me to explain the Phase 0 design back (workflow rule 6),
  then propose options for the structured logger.

## Project decisions

- Course capstone (Days 41–44); the spec is `capstone-kanban-brief.md`.
- **Built from scratch.** Nothing is copied from the course repo.
- **Phases 0–5** (roadmap in README): 0 foundations → 1 auth & data (+ structured logger
  early) → 2 RBAC → 3 real-time gateway → 4 frontend → 5 ops readiness.
- **Per-board RBAC:** `board_members.role` = owner | editor | viewer, enforced on REST
  guards and WebSocket events.
- Tooling: npm workspaces, Node 26 LTS, NestJS 12 (latest), TypeScript 6 everywhere, Vitest everywhere (not Jest), oxlint (not ESLint), ESM modules, GitHub Container Registry, `@dnd-kit`.
- Monorepo: `packages/api` (Nest CLI generated, trimmed), `packages/client` (Vite
  generated, trimmed), `packages/shared` (WebSocket event names + payload types used by
  both sides).
- `@kanban/shared` is compiled to `dist/` with `tsc` and consumed like a normal package.
  The root `postinstall` builds it, root `build` builds it first, and in dev run
  `npm run dev:shared` (watch mode) so edits reach the api/client. If an import from
  shared looks stale, rebuild it.
- Root scripts: `build`, `test`, `lint`, `typecheck` (Vitest doesn't type-check, so CI
  must run `typecheck` separately).
- Phase 0 work happens on `chore/phase-0-foundations`, branched from `main`.
- No hard deadline.
