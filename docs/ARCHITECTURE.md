# Architecture

## Principles

- **Plain HTML/JavaScript, no build step.** The app runs straight from the files, e.g. on GitHub Pages. There is no framework and no bundler; npm is only used for the tests.
- **Classic scripts instead of ES modules.** All files in `js/` are loaded by `index.html` one after another and share the global namespace (functions and `const`s are visible in every later file). This keeps the files simple; the dependencies follow from the load order. Moving to ES modules (`import`/`export`) later is possible but not required.
- **One project object `P`** holds all data. Every change ends with `commit()`: history for undo, automatic saving in the browser.
- **Measured values are objects** `{v, src, at}` (value in metres or degrees, source `laser` | `hand` | `lock`, timestamp). `null` means "not measured yet"; the app then works with an estimate and shows it with `≈`.
- **Sketch and dimensions are separate.** The sketch (`r.sketch`) is only the rough shape. The solver computes the real shape from the measured values; where nothing is measured, the sketch provides guide values.
- **User interface in German.** All visible texts are German (see [GLOSSARY.md](GLOSSARY.md) for the domain terms). Code, comments and docs are English. Some identifiers and stored values keep their German names (e.g. beam kind `'Pfette'`, file `kehl.js` = collar beams) because they are part of the file format.

## Load order and modules

| # | File | Purpose | Important functions |
| --- | --- | --- | --- |
| 1 | `util.js` | Version number, number format, vector shortcuts | `APP_VERSION`, `fmt`, `fmtM`, `parseNum`, `add/sub/mul/dot/cross/rot` |
| 2 | `geometry.js` | Polygons, offsets, triangulation | `polyArea`, `pointInPoly`, `segDist`, `lineX`, `offsetPoly`, `bandPoly`, `straighten`, `triangulate` |
| 3 | `model.js` | Data model, defaults, estimates | `DEFAULTS`, `EST`, `newProject`, `migrate`, `newRoom`, `M`, `mv`, `wallT`, `roomH` |
| 4 | `solver.js` | Shape solver, docking, position of openings/sections | `solveRoom`, `solveRoomRaw`, `cornerTargets`, `dockPlacement`, `wallGeom`, `openingSpan`, `sectionLine` |
| 5 | `section.js` | Roof per wall, dormers, purlins, section profile | `roofVals`, `ensureRoof`, `profileSegs`, `dormerGeom`, `beamVals`, `wallFrame`, `sectionProfile`, `segOwner`, `wallAlong` |
| 6 | `roof.js` | Ceiling surface of the room, volume, height lines, WoFlV, closed meshes | `roomRoof`, `buildPieces`, `envelopeFaces`, `profileAlong`, `heightLines`, `wallTopProfile`, `stepFaces`, `buildSolid`, `meshFromPolys`, `roomVolumeMesh`, `beamSolids` |
| 6a | `parts.js` | Since 0.7: built-ins in the room (interior wall, column, slope, floor opening), roof windows, outdoor spaces; since 0.8 interior wall as polyline (tool built-in → wall), void from the storey above; since 0.9 free object (box/cylinder, height above floor) | `partVals`, `partGeom`, `partGeomWall`, `partSegs`, `partSlopes`, `partDeduct`, `partField`, `addPartAt`, `pwallTap`, `finishPartWall`, `partHit`, `drawPartsPlan`, `drawPartWallPlan`, `partCard`, `partWallReref`, `drawPartsSection`, `roofWinGeom`, `roofWinSection`, `drawParts3D`, `voidsAbove`, `drawVoidsAbove`, `outsideHtml` |
| 6b | `kehl.js` | Since 0.8: beams across the wall (collar beams exposed in the room): position, visible pieces below the ceiling, plan, section, 3D, card | `isCross`, `beamOrder`, `kehlVals`, `kehlGeom`, `addKehlAt`, `drawKehlPlan`, `kehlHit`, `kehlSection`, `drawKehlSection`, `kehlHandles`, `secAddKehl`, `drawKehl3D`, `kehlSolids`, `kehlCard`, `kehlAct` |
| 7 | `state.js` | State `P` and `UI`, history, saving | `commit`, `undo`, `redo`, `saveLocal`, `setProject`, `validateSel` |
| 8 | `fields.js` | Measurement fields (uniform access), assigning measured values | `field(path)`, `nextField`, `assignValue`, `useChip`, `toast` |
| 9 | `laser.js` | Bluetooth connection to the laser | object `Laser` (`pick`, `use`, `auto`, `tap`, `measure`) |
| 10 | `draw_base.js` | Canvas, views, drawing helpers | `draw`, `w2s/s2w`, `fitPlan`, `planRooms`, `label` |
| 11 | `draw_plan.js` | Plan | `drawPlan`, `drawRoom`, `drawGhost`, `drawNotes`, `drawHeightLines`, `roomStatus` |
| 12 | `draw_section.js` | Section view (true section), tap targets, handles | `drawSection`, `sectionOpenings`, `sectionHandles`, `secHitAt` |
| 13 | `draw_3d.js` | 3D view | `draw3D`, `drawRoof3D`, `fit3D`, `camBasis`, `proj3` |
| 13a | `edit_3d.js` | Since 0.10: editing in 3D. While drawing, every face remembers its owner (`own3`/`rec3` → `PICK3`); a tap casts a ray through all faces (`hits3`, classes: elements, then roof/ceiling/floor/inner faces, then outer walls; tap again = next hit); selection via `UI.sel` (roof: `{kind:'wall', i, roof:true}`, room/ceiling: `{kind:'room', top?}`); card with jump buttons | `tap3D`, `pick3`, `drawSel3D`, `panel3DSel`, `sel3Sections`, `sel3NewSec`, `act3` |
| 14 | `ui_tools.js` | Toolbar, tabs, action bar | `setTool`, `setView`, `renderAll` |
| 15 | `ui_panel.js` | Side panel (cards) and their actions | `renderPanel`, `detailCard`, `secPanel`, `roofCard`, `openingCard`, `beamCard`, `topCard`, `sectionCard`, `areaHtml`, `doAct`, `commitEdit` |
| 15a | `ui_quick.js` | Quick entry at a number (small field: measure or type) | `openQE`, `closeQE`, `qeCommit` |
| 16 | `ui_edit.js` | Room editing, dialogs, storeys | `addRoom`, `splitWall`, `addOpening`, `addSection`, `rotateRoom`, `ask`, `openFloors` |
| 17 | `input.js` | Pen, finger, mouse | pointer events, `hitPlan`, `hitIsSelected`, `onTap`, `tapSelect`, dragging (`dragVertex`, `dragWall`, `dragSec`, `rotRoomDrag`, `rotSectionDrag`, …), snapping (`ghostSnapPt`, `ghostSnapMove`), note rectangle, `addBeam` |
| 18 | `export_rhino.js` | Export to .3dm | `loadRhino`, `buildRhino`, `doExport` |
| 18a | `pdf_writer.js` | PDF writer without a library (pages in mm, text, images) | `PdfDoc`, `PdfPage`, `pdfTextWidth` |
| 18b | `photo_store.js` | Images in the IndexedDB `messapp-photos`, images in the project file | `PhotoDB`, `prepPhoto`, `photoImage`, `projectFileJson`, `importPhotoData`, `photoGC` |
| 18c | `photos.js` | Photos in the plan, "Foto" tool | `drawPhotosPlan`, `photoHitPlan`, `startPhotoDrag`, `photoTapSelect`, `insertPhotos`, `photoCard` |
| 18d | `photo_view.js` | Photo view: marks, dimensions `p:`, rectification | `openPhotoView`, `closePhotoView`, `photoField`, `pvCalc`, `homography`, `drawMarks` |
| 18e | `pdf_sheet.js` | Survey sheet (dialog and pages) | `buildSheet`, `sheetPlanPage`, `sheetSections`, `sheetAreaTable`, `sheetMeasureList`, `sheetPhotos` |
| 19 | `app.js` | Project file, settings, start-up | `init()` (called at the very end) |

Since 0.8: `roofBand` (section.js) builds the roof thickness from the profile (outer edge with mitres, thickness per wall `w.roof.th`, dormer `o.th`, ceiling `r.ct`, otherwise `settings.roofT/ceilT`); `syncDockDoors` (ui_panel.js) runs in `commit()` and links doors in docking walls; `roomZ0(r)` (model.js) = storey elevation + floor offset `r.fz`; pen notes are drawn immediately and saved in batches (`flushNotes`, input.js), fingers are ignored while the pen is writing.
`parts.js` (since 0.7) is called directly by roof.js (slopes as planes, deductions), fields.js (`e:`), input.js, draw_plan/section/3d, ui_panel.js, export_rhino.js and pdf_sheet.js.

Files 18a–18e (since 0.6) hook into the others at a few marked places (`// [Photos]`); the list is in [PHOTOS-PDF.md](PHOTOS-PDF.md).

Add new files to `index.html` at the right place: after everything they use and before everything that uses them. Functions may call each other "forwards" as long as the call only happens at run time (after `init()`); only code that runs immediately while loading needs the earlier files.

## State

- `P` (state.js): the project, see [DATA-MODEL.md](DATA-MODEL.md). Saved.
- `UI` (state.js): view and selection, not saved (except `P.ui` = current storey and storey shown underneath).
  `view` (`plan`, `3d`, `sec:<id>`), `tool`, `room`, `sel` (plan: `{kind: wall|corner|opening|diag|section|beam|part|room, i|id}`), `msel` (since 0.7: corners selected with the marquee `[{room, i}]`), `ssel` (section: `{kind: 'roof', wall}` | `{kind: 'dormer'|'beam'|'opening'|'part', id}` | `{kind: 'top'}`); in 3D (since 0.10) `sel` applies with the additions `roof` (roof at wall `i`) and `{kind:'room', top}` (ceiling); `CAM.keep` keeps the 3D view after jumping out of 3D; `partKind` (last chosen kind of built-in), `note`, `notesSel` (notes selected with the rectangle), `active` (field path for the next measured value), `editing`, `chip` (value from the inbox), `floor`, `overlay`, `hide3D` (storeys hidden in 3D).
- **Select first, then drag (since 0.5):** dragging on something that is not selected only pans the view. `hitIsSelected()` checks whether the hit belongs to the selection; only then do `dragWall`, `dragVertex` etc. start. In a section there are handles (`secHandles`) only for the selected element (`UI.ssel`) and only for values that are not measured.
- `UI.photo` (photos.js): selected photo in the plan. `PV` (photo_view.js): open photo view (`PV.id`, tool, view, selected mark); while it is open, `photo_view.js` draws and handles input instead of the plan (`pvOpen()`).
- `QE` (ui_quick.js): open quick entry field at a number (`QE.path`). A laser value for this path closes it (`assignValue`).
- `G` (input.js): gesture in progress (drag, zoom, draw). `TOOLSTATE`: half-finished drawing of a tool.
- Caches: `solveCache` (shape per room), `roofCache` (roof per room). Both are renewed automatically via a key built from their input data.

## Data flow

```
Input (pen/finger, laser, side panel)
   │  changes P (sketch, measured values, openings, sections …)
   ▼
commit()  ──►  history (undo)  ──►  saveLocal() (localStorage, debounced)
   │
renderAll() ──► tools, tabs, side panel, inbox
   │
draw() ──► drawPlan / drawSection / draw3D
            │  query: solveRoom(r) → shape
            │         sectionProfile(r, s) → section
            │         roomRoof(r) → ceiling surface, areas, volume
```

Everything is redrawn completely (Canvas 2D). Derived values are never stored; they are computed from `P`.

## Measurement fields

Every measurable value has a **path** through which laser, manual entry, inbox and side panel access it the same way (`field(path)` returns `{kind: 'len'|'ang', label, get, set, est}`):

| Path | Value |
| --- | --- |
| `w:<room>:<i>` | length of wall i |
| `h:<room>` | clear room height, or ceiling / collar beam level above slopes |
| `c:<room>:<i>` | angle at corner i |
| `d:<room>:<id>` | diagonal |
| `o:<room>:<id>:w|h|sill|d|gh|ga` | opening: width, height, sill, distance to the corner; dormer: height of the dormer wall, pitch of the dormer roof |
| `rf:<room>:<wall>:hk|a|K<kink>_z|K<kink>_a` | roof at a wall: knee wall, pitch, height and pitch of a kink |
| `o:<room>:<id>:K<kink>_z|K<kink>_a` | kink in the dormer roof |
| `b:<room>:<id>:z|x|b` | purlin: underside, distance from its wall, width |
| `s:<room>:<id>:d` | section: position on the wall |
| `k:<room>` | wall thickness to the neighbouring room when docking |
| `e:<room>:<built-in>:…` | built-in (see parts.js) |
| `p:<photo>:<mark>:len|w|h` | dimension on a photo (see PHOTOS-PDF.md) |

`UI.active` is the target of the next laser value. `assignValue()` writes the value there and moves on with `nextField()` to the next sensible field ("measure and next"). Values without a target go to the inbox `P.inbox`.

## Computation core

### Shape of a room (solver.js)

The unknowns are the corner points. `solveRoomRaw` solves a least-squares problem (Levenberg–Marquardt, numerical derivatives):
- **hard:** measured wall lengths and diagonals (σ 1 mm), entered angles, corners close to multiples of 45° (mode `auto`, within 3°), position of corner A and direction of the first wall (gauge);
- **soft:** unmeasured walls (sketch length × mean scale of the measured ones), free angles (sketch angle).

Result: points, area, closing error, rank (how many dimensions are still missing), state per wall (`meas`, `calc` = determined by other dimensions, `est` = estimated).

Dragging a corner (input.js `dragVertex`): first the sketch is set to the solved shape (`rebaseSketch`), then only this corner moves. Measured walls/diagonals at the corner and fixed angles of the neighbouring corners act as circles or lines the corner has to stay on. Corners that end up just off 90°/45° after dragging are set to "free" so nothing slides afterwards.

### Docking (solver.js)

`r.dock = {to, wall, toWall, t, e, door}`: wall `wall` of this room lies opposite wall `toWall` of the neighbour, distance = wall thickness `t`, offset along the wall `e`. With a shared door (door in the child with `link` to the door in the neighbour, distance measured in the child), `e` follows from the door (`dockAnchor`). `solveRoom` first solves the room on its own and then places it rigidly against the neighbouring wall, so it moves along.

### Roof per wall, section (section.js, roof.js)

Since version 0.5, knee wall and pitch belong **to the wall**, not to the section: `r.walls[i].roof = {on, hk, a, hkE, aE, kinks}`. A kink (`kinks: [{id, z, a, zE, aE}]`) splits the slope: from height `z` the pitch `a` applies (mansard, "Dach teilen"). `profileSegs` turns this into a profile z(d) made of segments (d = distance from the wall inwards). The ceiling / collar beam level is `r.h` (estimate `r.hE`); without a value and with opposite slopes the room is open up to the ridge. A dormer is an opening in the plan (`type: 'dormer'`) with dormer wall `gh`, dormer roof `ga` and its own kinks.

**Ceiling surface of the room** (`roomRoof`): every profile segment is a plane. The plan is split into pieces (`buildPieces`: dormer areas, kink lines, wall lines, purlin strips); within each piece exactly one plane applies per wall. The ceiling there is the lower envelope of these planes and the flat ceiling, `z(p) = min(top, z_1(p), z_2(p), …)`. This way slopes intersect by themselves (ridge, hip, valley, mansard). Behind the line of its own wall (only possible at re-entrant corners inside the room) a slope does not apply; a vertical step is created there. The computation is exact, using polygon clipping (Sutherland–Hodgman):
- ceiling faces: per plane the area where it is the lowest (`envelopeFaces`);
- volume: sum of area × height at the centroid (exact, as the height is linear on each face);
- area with clear height ≥ h: room clipped by all half-planes `z_i ≥ h`;
- living area according to WoFlV § 4: ≥ 2 m full, 1–2 m half, < 1 m not counted;
- height lines: borders of these areas without wall pieces.

Limitation: overlapping dormers are not handled.

**Section** (`s = {id, name, wall, pos, ang}`): only position and angle. `sectionProfile` cuts the ceiling surface along the section line (`profileAlong`) and returns the line (`line`), the segments with their plane (`prof`), the dormer areas (`profM`), kinks, purlin cross-sections and the ends (`ends`, with wall and angle). `segOwner(rf, pl)` tells which element a segment belongs to (roof of a wall, dormer, purlin, ceiling); `wallAlong` converts between position in the section and distance from a wall (`d(t) = dS + k·t`, `k` = cosine for a wall hit at an angle). Values in a section are therefore the true values perpendicular to the wall; if the section hits a wall at an angle, the drawing shows the projection and adds the true angle.

**Purlins / beams** (`r.beams = [{id, wall, kind, x, b, z, xE, bE, zE}]`): bound to a wall, distance `x` from this wall to the near side of the purlin, width `b`, underside `z`. In the room the purlin is a strip parallel to its wall; within the strip the underside is added as a flat plane. This way 3D, walls (`wallTopProfile`), sections and volume show the purlin. Areas by height, WoFlV and height lines deliberately ignore purlins (they go up to the roof plane); `vol` subtracts the purlins, `vol0` does not.

**Closed meshes** (export): `buildSolid` builds polygons from the floor, ceiling faces, outer walls (edges split at neighbouring pieces) and vertical steps (`stepFaces`: dormer sides, purlin sides, wall lines); `meshFromPolys` closes T-junctions, triangulates, welds and orients consistently. `closed` = every edge belongs to exactly two triangles. `roomVolumeMesh` (up to the roof plane, with dormers), `beamSolids` (one solid per purlin).

Estimates: values that are not measured can be dragged at circles in the section view once the element is selected. They are stored as `hkE`, `aE` (roof of the wall), `zE`, `aE` (kink), `hE` (ceiling), `ghE`, `gaE` (dormer), `xE`, `bE`, `zE` (purlin); measured values always take precedence.

## Drawing

`draw()` batches calls via `requestAnimationFrame`. Coordinates: world in metres (y up), screen in CSS pixels; `w2s`/`s2w` with view `V` (plan), `SV[id]` (per section), `CAM` (3D). While drawing, the section view registers tap targets on numbers (`secTargets`), hit areas of elements (`secHits`, evaluated by `secHitAt`) and handles (`secHandles`), which the input code uses. Labels avoid each other (collision check in `tlab`).

## Input

Pointer events (pen, finger and mouse handled alike). Once the device has reported a pen, only the pen draws and a finger pans. Two fingers zoom. Snap (`P.settings.snap`): grid per zoom level, 45° angles, corners/walls of the storey shown underneath (`snapGhost`; corners 20 px, walls 12 px, takes precedence over the grid, hit shown as a pink ring). Since 0.7: a marquee in the plan (long press, or drag with the pen on an empty area) selects corners (`finishFence`); dragging at a selected corner moves all of them (`startMultiDrag`, `dragMulti`; end corners slide along the neighbouring wall). Pen strokes (sketch, note) run on a separate layer `#ink` (`inkSeg`, coalesced events) instead of redrawing the whole image. In a section the door, window, dormer and purlin tools create elements via `secCreate` (a window tapped onto the roof slope = roof window). Rotating: room with the circle above the room (`rotRoomDrag`, snaps at 15°), section line with the circle at its end (`rotSectionDrag`, snaps perpendicular to walls that the line then also hits).

## Saving and versions

- Automatically in the browser (`localStorage`, key `messapp.project.v1`), plus rolling backups `messapp.backup.1..3` every 10 minutes; additionally saved when leaving the page.
- Project file `.messapp.json` via the menu (format version `FORMAT_VERSION`, see [DATA-MODEL.md](DATA-MODEL.md)). New fields are only ever added; `migrate()` fills in what is missing.
- Raise `APP_VERSION` (util.js) and the `?v=…` suffixes in `index.html` together for every release, so Bluefy does not mix old cached files with new ones (see [CONTRIBUTING.md](../CONTRIBUTING.md#releases)).
