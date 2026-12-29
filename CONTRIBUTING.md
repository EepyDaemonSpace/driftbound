# Contributing to Driftbound

Bug reports, ideas and pull requests are welcome. For anything bigger than a small
fix, open an issue first so nobody builds something that doesn't fit the game.

## Getting started

Follow [Play it](README.md#play-it) to open the game in Godot 4.8.
[Working on it](README.md#working-on-it) shows the folders and the test command.

## Rules for changes

- Tuning values go in `godot/data/`, not in the code, and so does text the player sees.
- New rules or physics need a test in `godot/tests/`. All tests must pass.
- If it changes how the game looks, add before and after pictures to
  `production/qa/evidence/godot/`.
- New models, textures and sounds need a license that allows changing and sharing
  them. List them in `assets/provenance.yaml`. No real logos or photos of people.
- If a change goes against [the design](design/driftbound-gdd.md), update the design too.

## Pull requests

`main` is protected, so work on a branch and open a pull request.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):
`feat:`, `fix:`, `docs:`, `test:`, `refactor:` or `chore:`, then what changes for
the player.
