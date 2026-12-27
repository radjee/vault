# Changelog

## Unreleased

- Item kinds: a map can list kinds (e.g. games and books); readers switch between _All_ and one kind,
  and counts, eras and trails follow. Each kind can give its stars a shape (circle, diamond, square).
- First version: data-driven timeline map engine with trails, branch key, filter, per-star cards,
  ticks saved in the browser, and per-map themes (colours, display font, backdrop texture).
- Sample maps: Programming languages, Electronic music.
- CI: format, lint, unit and data tests, browser tests (phone + desktop), gitleaks, zizmor;
  deploy to GitHub Pages after CI passes; Dependabot with grouped minor/patch updates and auto-merge.
- Keyboard focus stays on the star, tick or branch chip after each action; Escape returns focus to the star.
- The "Skip to content" link no longer breaks the page; a slow map load can no longer replace a newer one.
- Dependabot auto-merge only for minor and patch updates it can identify; rollback works with merge commits.
