# Contributing to MessApp

Thanks for your interest! MessApp is a small project maintained in spare time, so clear issues and focused pull requests help a lot. Issues and discussions may be written in English or German.

## Ways to help

- **Report bugs** with the bug report template – screenshots and a small invented project file are ideal.
- **Test on other devices:** other Bosch lasers, other tablets, other browsers with Web Bluetooth. The page `tools/bluetooth-test/` shows what a laser sends.
- **Write tests** for existing behaviour: many browser tests still mainly print values; turning them into `env.check`/`env.near` assertions is a great first contribution.
- **Translate the UI:** a language switch (German/English) is planned. Please open an issue first so we can agree on the approach.
- **Code:** fixes and features – for anything larger than a small fix, open an issue first and describe the plan.

## Development setup

Requirements: Node.js 18+, Google Chrome (for the tests), Git.

```sh
git clone https://github.com/<your-github-name>/MessApp.git   # your fork
cd MessApp
npm install          # installs playwright-core for the tests (no browser download)
npm start            # http://localhost:8765/
npm test             # all browser tests, about 2 minutes
```

There is no build step: edit the files in `js/`, `css/` and `index.html` and reload the page. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before larger changes, and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the test setup.

## Pull requests

1. Fork the repository and create a branch from `main` (`fix/section-label-overlap`, `feature/ui-language-switch`).
2. Keep the change focused: one bug or feature per pull request.
3. **Tests:**
   - Every bug fix comes with a test that fails without the fix.
   - Every new feature comes with a test in `tests/e2e/` that exercises it the way a user would and asserts the result (`env.check`, `env.near`).
   - `npm test` must pass. The same tests run automatically on every pull request (GitHub Actions); a pull request is only merged when they are green.
4. **Real device:** the laser connection and touch/pen input cannot be tested automatically. If your change touches them, try it on an iPad with Bluefy (or say in the pull request that you could not) – the pull request template has a short checklist.
5. Update the docs in `docs/` when behaviour, the data model or the export changes.
6. Fill in the pull request template. Screenshots for visible changes are very welcome.

The maintainer reviews pull requests and may ask for changes. Please be patient – reviews can take a few days.

## Coding guidelines

- **Plain JavaScript, no build step, no framework, no new runtime dependencies.** The only library is `rhino3dm/` (bundled). The app must keep working offline and directly from the files.
- **Classic scripts sharing the global namespace**, loaded in a fixed order by `index.html`. New files go to the right place in that order (see ARCHITECTURE.md).
- **Language:** UI texts in **German** (until the language switch exists), code identifiers, comments and docs in **English**. German domain terms are listed in [docs/GLOSSARY.md](docs/GLOSSARY.md).
- **Data model:** only add fields, never change the meaning of existing ones. Give new fields a default in `migrate()` (model.js). Old project files must keep opening – see [docs/DATA-MODEL.md](docs/DATA-MODEL.md).
- **Rhino export:** layer names and User Text keys are used by Grasshopper definitions. Don't rename them; add new ones.
- **Measured values** are read and written only through `field(path)`; finish a change with `commit()` and `renderAll()`.
- Follow the style of the surrounding code (2-space indentation, single quotes, semicolons). Keep functions small enough to understand, and add a short comment where the geometry is not obvious.
- **No personal data** in fixtures, screenshots or examples: no real addresses, names or photos of real homes.

## Releases

Releases are made by the maintainer:

1. Raise `APP_VERSION` in `js/util.js`.
2. Set all `?v=…` suffixes in `index.html` to the same number (stops Bluefy from mixing cached old and new files).
3. Add the changes to `CHANGELOG.md`.
4. Merge to `main` – GitHub Pages serves the `main` branch, so the new version is live a minute later – and create a tag `v0.x` with a GitHub release.
5. On the iPad, reload the page; the version is shown at the top of the menu (☰).

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
