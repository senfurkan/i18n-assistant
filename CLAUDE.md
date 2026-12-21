# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Requires Node >= 22.18.0. All commands run from the repo root.

- `npm run check`: typecheck, lint, format check and tests together. Run it before you call work done.
- `npm run typecheck`: `tsc --noEmit`, currently scoped to `packages/core` only (see below).
- `npm run lint` / `npm run format` / `npm run format:check`
- `npm test`: Vitest, single run across the whole repo. There's no vitest config, so it uses the defaults and picks up `*.test.ts` anywhere.
- Run a single test file with `npx vitest run packages/core/src/normalize.test.ts`. Run a single test by name with `npx vitest run -t "Turkish İ/I"`.

## Architecture

This is an npm workspaces monorepo. The workspace globs are `packages/*` and `apps/*`, but only `packages/core` (`@i18n-assistant/core`) exists so far.

- **No build step.** TypeScript is never compiled to `dist`. `tsconfig.base.json` sets `noEmit` and `allowImportingTsExtensions`, and package `exports` point straight at `.ts` source (for example `"." : "./src/index.ts"`). Code runs through Node's native type stripping (that's why Node 22.18+ is required) and through Vitest.
- Because of that, `erasableSyntaxOnly` is on. Don't use `enum`, `namespace`, parameter properties, or anything else that needs transpiling.
- Relative imports must include the `.ts` extension (`./normalize.ts`), because of NodeNext resolution plus `allowImportingTsExtensions`.
- `verbatimModuleSyntax` plus the ESLint rule `consistent-type-imports` mean type-only imports must use `import type`.
- The strict flags beyond `strict` are `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Indexed access returns `T | undefined`, and optional props can't be assigned an explicit `undefined` unless the type allows it.
- **Adding a package:** give it a `tsconfig.json` that extends `../../tsconfig.base.json`. Also extend the root `typecheck` script, because it only runs `tsc -p packages/core` right now.

## Domain notes

- Text matching goes through `normalizeText` in `packages/core/src/normalize.ts`: trim, collapse whitespace, then `toLocaleLowerCase('tr-TR')`. Always use the `tr-TR` locale for case folding. A plain `toLowerCase()` maps `I` to `i` instead of `ı` and corrupts Turkish words. A test exists specifically to document this.
- Language: all code comments, test descriptions (`describe`/`it`), docs and READMEs are written in English. User-facing UI strings inside `fixtures/` stay Turkish, because they are the tool's input data.

## Style

Prettier uses single quotes, semicolons, trailing commas and a print width of 100. ESLint uses `typescript-eslint` strict, with `eslint-config-prettier` last so formatting rules don't conflict.

## Project rules

- `packages/core` must not use Node APIs (`fs`, `path`, `process`). It has to run in the browser too. File I/O is injected from outside.
- `fixtures/` is read-only. The CLI copies it into `.demo/` and works there.
- `typescript` is pinned to `~6.0.x` because `typescript-eslint` requires `<6.1.0`. Do not upgrade to TS 7.
- Ask before adding a new dependency: why is it needed, and can it be done without one?
- `SessionInput` objects are immutable. Never mutate `files`, `tr` or `en` in place; create a new input object instead. The session caches scan results in a `WeakMap` keyed by the input object, so a mutated input gives stale results. In Vue, keep the input in `shallowRef` or wrap it with `markRaw`, never inside `reactive()` (a reactive proxy is a different object than the one used as the cache key).
