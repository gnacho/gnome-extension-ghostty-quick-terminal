---
type: Guide
title: Contributing
description: How to propose, implement and land a change.
status: draft
---

# Contributing

## Setup

Run the bootstrap once after cloning. It installs the pre-commit hooks and
generates local tool shims. It needs [pre-commit](https://pre-commit.com) on
the path.

```sh
make setup
```

`make check` installs ESLint and GNOME Shell's rules for it into
`node_modules` on first run; that needs `npm` and network access. The
tooling never ships in the extension.

## Workflow

1. State the scope in one sentence: what unit of work, what target, what
   outcome.
2. Create a worktree with a conventional branch name (`feat/`, `fix/`,
   `docs/`, `chore/`, `refactor/`), rebased on the latest `main`.
3. Implement the change together with its tests and docs.
4. Run `make check`. The installed hooks run the same gates: the linters on
   commit, the commit message rules on `commit-msg`, the unit tests on push.
   A user-visible string also needs `make po` before the commit.
5. Commit in logical units with Conventional Commits messages.
6. Get a reviewer pass before pushing.

## Translations

Every string the preferences and the panel menu show goes through gettext,
under the `ghostty-quick-terminal` domain declared in `metadata.json`. The
catalogues live in `po/`, and `gnome-extensions pack --podir` compiles them
into the bundle, so there is no `.mo` file in the tree.

After changing or adding a user-visible string, run `make po`. It
regenerates the template from the sources and merges it into every
catalogue, which leaves a new string untranslated rather than guessed.
`make po/check` then confirms the catalogues compile and that none of them
has fallen behind the template; it is part of `make check`.

Two rules the extraction depends on. A string that gettext must see has to
be a single literal: concatenated fragments are three messages a translator
cannot assemble, so keep the line long instead. And a module with no GNOME
imports, which is what makes it unit testable, cannot call `gettext`: it
marks its strings with `N_` for the extractor and the caller translates
them, as `lib/windowActions.js` does, or takes a translation function as an
argument, as `conflictMessage` does.

## Commit messages

Summary line first, under 50 characters where practical, 72 as the hard
limit. No trailers, no emoji. Prefer amending or fixing up the owning commit
over stacking fix commits on an active branch.
