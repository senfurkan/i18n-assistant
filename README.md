# i18n-assistant

Finds hardcoded text in Vue templates and turns it into i18n keys, asking you only about what is
missing.

[![CI](https://github.com/senfurkan/i18n-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/senfurkan/i18n-assistant/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Live demo:** https://senfurkan.github.io/i18n-assistant/

## What it shows

The tool scans the `<template>` of each Vue file for hardcoded, user-facing text. Text that
already has a key in the locale files is replaced with that key; only the rest becomes a
question. The same text is never asked twice, and a new translation is rejected if the same
Turkish text already has a key, so no duplicate translations are created.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img alt="The web demo after two answers: highlighted findings in the source on the left, the question wizard in the middle, the line diff of the result on the right." src="docs/screenshot-light.png">
</picture>

![The CLI: create a key, skip a text, Ctrl+C, run again and continue, pick one of two matching keys.](docs/cli-demo.gif)

Recorded with [VHS](https://github.com/charmbracelet/vhs) from [`docs/demo.tape`](docs/demo.tape).

## Why this exists

I worked on a large ERP for textile factories. Its translations were moving from JSON files to a
backend. The codebase had duplicate keys and hardcoded Turkish text, and the plan was to clean it
up by hand. I built a tool to do it instead. This repository is a clean-room demo of that idea:
new code, sample data, no code or data from that project.

## Try it

**In the browser, no install:** open the [live demo](https://senfurkan.github.io/i18n-assistant/).
Your answers are kept in the browser's local storage.

**In the terminal** (Node >= 22.18):

```sh
git clone https://github.com/senfurkan/i18n-assistant.git
cd i18n-assistant
npm install
npm run demo:cli:reset
```

The CLI works on `.demo/`, a fresh copy of `fixtures/`. When it finishes, compare the two:

```sh
git diff --no-index fixtures .demo
```

## How it works

```mermaid
flowchart LR
  core["packages/core<br/>(no Node APIs)"]
  cli["packages/cli<br/>terminal, @clack/prompts"]
  web["apps/web<br/>Vue 3 + Vite"]
  core --> cli
  core --> web
```

1. **scan**: parse the template with `@vue/compiler-dom` and collect text nodes and user-facing
   attributes (`placeholder`, `title`, `aria-label`, ...), with their offsets.
2. **match**: normalize each text and look it up in the flattened Turkish locale: one key, more
   than one key (ambiguous), or none (new).
3. **session**: ask one question per distinct text (create, pick, use another key or skip); the
   state is just the list of answers.
4. **apply**: replace each answered text with `$t('key')` from the last offset to the first, and
   write the new keys to `tr.json` and `en.json`.

## Technical decisions and why

- **One core for two UIs, no Node APIs in core.** The CLI and the web demo use the same
  `packages/core`; file I/O is passed in from outside. An ESLint rule (`no-restricted-imports`
  and `no-restricted-globals`) fails the build if core imports `fs`, `path`, `node:*` or uses
  `process`. _Rejected:_ separate logic per UI, which would drift apart.
- **`@vue/compiler-dom` instead of regex.** The real Vue parser knows what is a text node, an
  interpolation, a bound attribute or a comment, and gives exact offsets. _Rejected:_ regex,
  which breaks on nested tags, `{{ }}` and multi-line attributes.
- **`tr-TR` case folding.** Matching uses `toLocaleLowerCase('tr-TR')`, so `İPTAL` matches
  `İptal` and `I` becomes `ı`. _Rejected:_ plain `toLowerCase()`, which maps `I` to `i` and
  corrupts Turkish words.
- **Derived session state.** The session stores only the answer history; every view (progress,
  current question, statuses) is computed from it. Undo is `history.slice(0, -1)`. _Rejected:_
  mutable per-item state, which needs its own undo logic and can get out of sync.
- **Fingerprint on resume.** A saved session stores a hash of the input files and locales. If
  they changed since, resuming is refused, because the saved offsets would point at the wrong
  text. _Rejected:_ resuming anyway and hoping the offsets still fit.
- **No magic-string, no diff library.** Replacements are applied from the last offset to the
  first, so no offset shifts. The web diff is a small line diff written for this project.
  _Rejected:_ extra dependencies for two small, well-tested functions.
- **Structured error codes.** Core errors carry a `code` and `params` next to the English
  `message`. The CLI prints the message; the web UI translates the code into English or Turkish.
  _Rejected:_ English-only strings that a translated UI cannot show in its own language.
- **Dogfooding.** The web UI is linted with `vue/no-bare-strings-in-template`, so its own
  templates contain no hardcoded text. _Rejected:_ an i18n tool whose own UI fails the check.
- **No build step.** Packages export `.ts` source and run on Node's native type stripping
  (Node >= 22.18). Only the web app is bundled, by Vite. _Rejected:_ compiling every package to
  `dist`, which adds a step and stale-output bugs. As a result `erasableSyntaxOnly` is on: no
  `enum`, `namespace` or parameter properties.
- **TypeScript pinned to `~6.0.x`.** `typescript-eslint` declares a peer dependency of
  `typescript <6.1.0`. _Rejected:_ upgrading TypeScript and running an unsupported combination.

## Project structure

```text
packages/core/   Scanner, matcher, session, apply, key suggestions. Runs in Node and the browser.
packages/cli/    Interactive terminal UI with resumable sessions (@clack/prompts).
apps/web/        Vue 3 + Vite live demo: source, wizard and result panes.
fixtures/        Sample "messy" Vue project and locale files. Never modified.
scripts/         prepare-demo.ts: copies fixtures/ into .demo/ for the CLI.
docs/            Screenshots and the VHS script for the CLI recording.
.github/         CI (check + build) and GitHub Pages deploy workflows.
```

## Scripts

| Script                   | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| `npm run dev`            | Starts the web demo with Vite.                                       |
| `npm run build`          | Type-checks and builds the web demo into `apps/web/dist`.            |
| `npm run check`          | Typecheck, lint, format check and tests. CI runs this.               |
| `npm test`               | Runs all tests once with Vitest.                                     |
| `npm run demo:cli`       | Runs the CLI on `.demo/`; creates it from `fixtures/` if missing.    |
| `npm run demo:cli:reset` | Deletes `.demo/` (and any saved session), copies again and runs CLI. |

## Testing

Tests run with Vitest. They cover the scanner (what is found and what is ignored, per the
[fixtures README](fixtures/README.md)), Turkish normalization, locale flattening, matching, the
session (questions, same-text propagation, undo, save and resume, every error code), key
suggestions, the CLI flow with a fake prompter and in-memory workspace, and the web app's pure
logic (line diff, source segments, tabs keyboard handling, error text, UI translation keys).

The key test is the **round trip** in `packages/core/src/apply.test.ts`: it answers every
question on the fixtures, applies the result and scans the output again. Only the one skipped
text may be left, the `.vue` files must still parse, the `<script>` block must be untouched, and
`tr.json` and `en.json` must have the same keys, with every key used in a template present in
both.

## Accessibility notes

- **Status is not color only.** Each finding in the source pane has a symbol and screen-reader
  text next to its color (current, open, matched, answered, skipped), and there is a legend.
- **WAI-ARIA tabs.** File tabs use `tablist`/`tab`/`tabpanel` with Left/Right/Home/End keys.
- **Reduced motion.** Smooth scrolling and the highlight animation on changed lines are off when
  `prefers-reduced-motion: reduce` is set.
- **Wizard first in the DOM, on purpose.** The DOM order is Wizard, Source, Result; on desktop the
  CSS grid places Source on the left. The question is the main task, so keyboard and
  screen-reader users reach it first, and on a phone it is at the top of the stack.
- Form errors are announced (`role="alert"`) and linked to the field with `aria-invalid` and
  `aria-describedby`; the page `lang` follows the UI language.

## Known limitations

These are known gaps of the scanner and of `applySession`.

- **Text mixed with interpolation is split.** In `<p>Merhaba {{ name }}</p>` only `Merhaba` is
  found and replaced, so the sentence ends up in two pieces. The proper fix is one key with a
  parameter, `$t('key', { name })`. Out of scope for now.
- **Entities are replaced together with the text.** In `<button>&nbsp;Kaydet</button>` the
  finding covers `&nbsp;Kaydet`, so the `&nbsp;` disappears when the text becomes
  `{{ $t('key') }}`.
- **Strings inside `<script>` are not scanned.** Only the `<template>` block is read, so a text
  such as `toast('Kaydedildi')` in `<script setup>` is not found.
- **Keys in existing locale files outside `[a-zA-Z0-9_.-]` are rejected only at apply time.**
  `flattenMessages` accepts any key, so such a key can be chosen during the session, and
  `applySession` throws when it would write it into a template.

## License

[MIT](LICENSE) © 2026 Furkan Şen
