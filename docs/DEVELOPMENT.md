# Development

## Run locally

Web Bluetooth and loading the scripts need a web server (not `file://`). In the repository folder:

```sh
npm start              # serves on http://localhost:8765/
```
or without Node: `python -m http.server 8765`.

Desktop Chrome and Edge support Web Bluetooth on `localhost`, so you can connect a real laser from a PC. The iPad needs HTTPS (e.g. GitHub Pages or your fork's Pages site) and the Bluefy browser.

## Automated tests

`tests/` contains browser tests driven by [Playwright](https://playwright.dev/) (`playwright-core`, no bundled browsers). They open the app in headless Google Chrome. `tests/lib/mock-laser.js` replaces `navigator.bluetooth` with a simulated laser that sends real Bosch frames (`window.__laser.press(3.455)` = the measure button).

Setup (once, Node.js 18+ and Google Chrome required):

```sh
npm install
```

Run:

```sh
npm test                    # all tests, one after another (about 2 minutes)
npm test -- 13              # only tests whose file name contains "13"
npm test -- --jobs 3        # three at a time
```

`tests/run.js` starts its own web server on port 8765 (`MESSAPP_PORT` to change it). Chrome is found automatically; set `CHROME_PATH` to use a specific browser binary. Each test prints values (partly with German labels), writes screenshots to `tests/output/shots/` and exported files (`.3dm`, `.pdf`, `.messapp.json`) to `tests/output/`, and ends with `RESULT: passed` or `RESULT: failed`. The full log of every test is in `tests/output/logs/`.

A test fails if
- the page throws an error or logs a console error,
- a `check`/`near` assertion or a test-specific check fails,
- the script crashes or times out.

| Test | Covers |
| --- | --- |
| `00-engine` | geometry engine without UI: gable roof, purlin, hip, dormer, mansard, closed meshes – compared with fixed expected values |
| `01-laser-sketch-measure` | connect, straighten a sketch, measure-and-next by laser, measure button, inbox, undo |
| `02-door-section-export-reload` | door and section, section profile, Rhino export, save and reload |
| `03-autoconnect-reconnect` | automatic connect, finger sketch, zoom, connection loss and reconnect |
| `04-corner-tools-multiroom` | corner tool, diagonal, fixed angle, split wall, delete corner, several rooms, inbox assignment, decimals |
| `05-export-rhino3dm-from-cdn` | Rhino export when the `rhino3dm/` folder is missing (library from the CDN, redirected locally) |
| `06-dormer-door-lock-notes` | dormer, door swing, lock, select and drag a wall, snap, notes, hiding |
| `07-storeys-docking-text-notes` | storeys, docking with a shared door, text notes, dimension chains |
| `08-roof-hull-heightlines-woflv` | acute corners, dragging corners, selecting notes, window in a section, handles only on the selected element, roof envelope with hip, height lines, WoFlV, dormer, closed mesh, snap to storey, export |
| `09-purlins` | purlin on a wall: create, measure by laser, drag handles, volume with/without purlin, notch in the gable wall, hip, solids, delete, export |
| `10-migrate-v0.4-project` | load a project saved by version 0.4 (`tests/fixtures/project-v0.4.json`): migration to format 2, section S3 without errors |
| `11-section-editing` | section: tap elements, drag handles, kink (split roof), tap and type a number, window from the section, purlin, notes in the section and rectangle selection |
| `12-plan-select-rotate` | plan: select first then drag, rotate room and section, ⟂ to the wall, window in a dormer, purlin tool, snap to storey, hide storey in 3D, export |
| `13-photos-pdf-sheet` | photos and survey sheet: insert, attach to a room, drag, resize, photo view with reference rectangle (rectification), segments by laser, pen, text, undo, photo on a wall and in a section, PDF via the dialog, project file with images and reopening |
| `14-marquee-pen-layer-fixed-dims` | marquee (long press, pen), moving corners together, pen layer, creating in a section (door, window, dormer, purlin), fixed dimensions, export with `A_` prefix |
| `15-built-ins-roof-windows-balcony` | built-ins (column, wall, floor opening, slope), deductions and WoFlV, section through built-ins, roof window from a section, 3D, balcony (outdoor space), export, PDF |
| `16-collar-beams` | collar beams (beam tool → Kehlbalken), measure, drag, "next beam", sections along and across, create in a section, 3D, volume deduction, export |
| `17-interior-wall-polyline` | interior wall as polyline (draw, measure, add/remove kink, side of the thickness, drag kink, switch corner and reference wall, old 0.7 wall), section through the wall, roof thickness, falling kink, door in a docked outdoor space, raised floor, void from the storey above, fast pen strokes (palm, dot, abort), export with wall axes, PDF |
| `18-generic-object` | object (built-in → Objekt): name, cylinder, dimensions, height above floor, area and volume deduction, floating duct, section, 3D, switching kind, export, PDF, project file |
| `19-edit-in-3d` | editing in 3D: tap object, window, roof, ceiling; tap again = behind; change a value in the card; laser value into the active field; jump to the plan (view is kept); zoom in; "+ Schnitt hier"; open a section; room from the list; tap empty space; room on the storey above; collar beam, purlin, dormer, roof window, slope |

Checking exported Rhino files with Python: `pip install rhino3dm`, then `python tests/tools/check_3dm.py tests/output/out8.3dm`.

### Writing a test

Copy an existing test that is close to your change (`tests/e2e/_template.js` shows the minimal structure). Rules:

- One file per feature or bug, named `NN-short-description.js`.
- Drive the app the way a user would (click, tap, drag, `window.__laser.press(…)`), and read state with `page.evaluate(() => …)` – all app functions and `P`/`UI` are global.
- Turn expectations into assertions with `env.check(errs, condition, 'message')` or `env.near(errs, actual, expected, tolerance, 'message')`. Printing values is helpful for debugging, but only assertions protect against regressions.
- End with `env.finish(errs)` and `await browser.close()`.
- Keep it deterministic: no real network (route it like `05-…`), no dependence on the current date, fixed random seeds where possible.
- Put input files in `tests/fixtures/` (only neutral, invented data – no real addresses, names or photos of real homes).

## Making changes

- Every file starts with a header that says what it is responsible for. Put new functions in the matching file; for new files mind the order in `index.html` ([ARCHITECTURE.md](ARCHITECTURE.md)).
- Only ever add data, never reinterpret it: new fields with a default in `migrate()` (model.js). For real format changes raise `FORMAT_VERSION` and convert ([DATA-MODEL.md](DATA-MODEL.md)).
- Always read and set measured values via `field(path)`, then `commit()` and `renderAll()`.
- No external libraries besides rhino3dm.js; everything works offline once the page has been loaded.
- UI language German, dimensions in metres with a decimal comma.

## Releases

See [CONTRIBUTING.md](../CONTRIBUTING.md#releases).
