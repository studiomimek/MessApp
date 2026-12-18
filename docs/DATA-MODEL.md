# Data model

The project file `.messapp.json` is the project object `P` as JSON. The same is stored in the browser under `localStorage['messapp.project.v1']`.
Lengths in metres, angles in degrees, plan coordinates in metres (x to the right, y up).

Some keys and values are German abbreviations or words (e.g. `hk` = Kniestock/knee wall, `kind: 'Pfette'`). They are part of the file format and must not be renamed; see [GLOSSARY.md](GLOSSARY.md).

## Measured value

```json
{"v": 3.455, "src": "laser", "at": 1797122238727}
```
`src`: `laser` (from the device), `hand` (typed in), `lock` (estimated value fixed with the lock, not measured). A missing value is `null`.

## Project

```js
{
  format: 'messapp', version: 2,          // format version (FORMAT_VERSION); 2 since app 0.5
  id, name, created, modified,
  settings: {decimals: 3, wallT: 0.24, roomH: 2.5, sound, autoConnect, keepAwake, measRef: 'back'|'front',
             snap: true, snapGhost: true, heightLines: true,
             roofT: 0.30, ceilT: 0.20},       // since 0.8: default roof and ceiling thickness in m
  floors: [{id, name: 'DG', elev: 0}],    // elevation of the floor in m
  rooms: [Room],
  notes: [Note],                          // plan and section notes
  inbox: [{id, v, src, at, info}],        // inbox of measured values (values without a target)
  photos: [Photo],                        // since 0.6, see PHOTOS-PDF.md (the images themselves are in IndexedDB)
  sheet: {addr, by, paper, scale, …},     // since 0.6: survey sheet settings
  ui: {floor, overlay}                    // storey last edited and storey shown underneath
}
```

## Room

```js
{
  id, name, nr, use, floor,               // floor = id of the storey
  hidden: false,
  h: Value|null, hE,                      // clear room height, or ceiling / collar beam level above slopes; hE = dragged estimate
  sketch: [[x, y], …],                    // sketch (corners A, B, C …), set to the solved shape when editing
  walls: [{len: Value|null, t: thickness|null, roof: Roof|null}],   // wall i runs from corner i to corner i+1
  corners: [{mode: 'auto'|'free'|'fix', ang: degrees|null}],        // auto: snaps near multiples of 45°
  diags: [{id, a, b, len: Value|null}],
  openings: [Opening],
  sections: [Section],
  beams: [Beam],
  parts: [BuiltIn],                       // since 0.7: interior walls, columns, slopes inside the room, floor openings
  outside: false, outF: 0.25,             // since 0.7: outdoor space (balcony, terrace, roof terrace), share of the living area
  fz: Value|null, fzDn: false,            // since 0.8: floor higher (fzDn false) or lower than the storey (split level, steps)
  ct: number|null,                        // since 0.8: ceiling thickness in m (empty = settings.ceilT)
  dock: null | {to: roomId, wall, toWall, t: Value|null, e: offset, door: openingId|null,
                noLink: [openingId]}      // since 0.8: doors of the neighbour that are deliberately not linked here
}
```

## Opening

```js
{
  id, type: 'door'|'window'|'dormer'|'roofwin', wall,
  w, h, sill: Value|null,                 // width, height, sill; roof window (since 0.7): h = length in the slope, sill = lower edge above floor, sillE = estimate
  pos: {ref: 'a'|'b', d: Value} | {t: 0..1},   // distance to the corner (a = wall start) or rough position
  swing: 'in'|'out', hinge: 'a'|'b',      // door: swing, hinge side (DIN left/right is derived from it)
  gh, ga: Value|null, ghE, gaE,           // dormer: height of the dormer wall, pitch of the dormer roof; …E = dragged estimate
  kinks: [Kink],                          // dormer: kinks in the dormer roof
  link: openingId,                        // shared door of a docked room (dimensions come from the neighbour)
  th: number|null                         // since 0.8: dormer: thickness of the dormer roof in m (empty = settings.roofT)
}
```
Since 0.8 `syncDockDoors()` (ui_panel.js, on every `commit()`) links doors in the docking wall automatically: a door of the neighbour appears here as a linked door (`link`); a door placed here moves into the neighbouring room and stays linked here.

## Roof at a wall (since format 2)

```js
{
  on: true,                               // slope at this wall (false = vertical up to the ceiling)
  hk, a: Value|null, hkE, aE,             // knee wall (Kniestock), pitch; …E = dragged estimate
  kinks: [Kink],                          // "Dach teilen": further pitches above
  th: number|null                         // since 0.8: roof thickness in m (empty = settings.roofT), for section, roof windows, export
}
```
Kink: `{id, by: 'z'|'d', z, d, a: Value|null, zE, dE, aE}` – from height `z` (by 'z', default) or from distance `d` from the wall (by 'd', since 0.7, for flat pieces like a collar beam level/ceiling in a dormer or a mansard) the pitch `a` applies (0 = flat). Since 0.8 `a` may be negative after a kink (down to −60°, "falling").

## Purlin / beam (since format 2)

```js
{id, wall, kind: 'Pfette'|'Fußpfette'|'Mittelpfette'|'Firstpfette'|'Balken'|'Unterzug'|'Kehlbalken',
 x, b, z: Value|null, xE, bE, zE,       // distance from wall 'wall' to the near side, width, underside
 dir: 'x'|undefined, ref: 'a'|'b', hb: Value|null, hbE}   // since 0.8: dir 'x' = across the wall (collar beam, kehl.js)
```
`kind` values: Pfette = purlin, Fußpfette = wall plate, Mittelpfette = middle purlin, Firstpfette = ridge purlin, Balken = beam, Unterzug = downstand beam, Kehlbalken = collar beam.

Beams lying across (`dir: 'x'`): `x` distance along the wall from corner `ref` to the near side, `b` width, `hb` height, `z` underside. The beam is visible where the ceiling is higher than its underside; it is subtracted from the volume. Measurement fields `b:<room>:<beam>:<z|x|b|hb>`.

## Built-in (since 0.7, `r.parts`)

```js
{id, kind: 'wall'|'col'|'slope'|'void'|'obj', wall, ref: 'a'|'b',
 x, d, l, t, h, z0, z1: Value|null, xE, dE, lE, tE, hE, z0E, z1E,
 a: Value|null, aE, side: 'L'|'R', segs: [{id, l, a: Value|null, lE, aE}]}   // since 0.8, walls only
```
Rectangle in the room, aligned to the reference wall `wall`: `x` distance along the wall from corner `ref` to the near edge, `d` distance from the wall, `l` length along, `t` depth across, `h` height (wall/column, empty = up to the ceiling), `z0`/`z1` height of the underside of a slope at the end towards the wall start/wall end.

Object since 0.9 (`kind: 'obj'`): `name` (free text), `shape: 'box'|'cyl'` (box or cylinder within the rectangle l × t), `h` height, `zb`/`zbE` height of the underside above the floor, `ded` (true = deduct from area, living area and volume). Additional measurement field `…:zb`.

Wall since 0.8 as a polyline (`partGeomWall`): start at `x` (along from corner `ref`) and `d` (from the wall), first piece with length `l` and direction `a` (degrees to the reference wall: 0 = from corner a to b, 90 = across into the room; default 0, or 180 with `ref: 'b'`), further pieces in `segs`. The line is one face of the wall; the thickness `t` lies to the left (`L`) or right (`R`) of the direction of travel (default `L`, `R` with `ref: 'b'`; this way walls from 0.7 stay where they were). Additional measurement fields `e:<room>:<built-in>:a`, `…:S<id>_l`, `…:S<id>_a`.

Effect (parts.js, roof.js): a slope is a further plane of the ceiling within the rectangle; walls, columns (from 0.1 m² and 1.5 m height) and floor openings are subtracted from area and living area, walls and columns also from the volume. Measurement fields `e:<room>:<built-in>:<x|d|l|t|h|z0|z1>`.

## Section

```js
{id, name: 'S1', wall, pos: {ref, d} | {t}, ang: 90}     // start on wall 'wall', angle to the wall
```
Up to format 1 the section carried the roof values (`L`, `R`, `top`, `beams`). `migrateV5()` (state.js) moves them to the walls at both ends (`walls[i].roof`) when loading, the ceiling to `r.h` and the purlins to `r.beams` (with the wall of their side). Older files may still have dormer values on the section (`L.g`, `L.gh`, `L.ga`); `migrateDormers()` turns them into a dormer in the plan.

## Note

```js
{id, floor, pts: [[x, y], …], color?, sec?}              // pen stroke
{id, floor, type: 'text', p: [x, y], text, size: 15, sec?}  // text
```
`sec` = id of a section: the note then lies in this section, `x` = position along the section line, `y` = height.

Photos (`P.photos`, since 0.7 also `wall` = reference to a wall and `sec` = photo in a section): see [PHOTOS-PDF.md](PHOTOS-PDF.md).

## Storage in the browser

| Key | Content |
| --- | --- |
| `messapp.project.v1` | current project |
| `messapp.backup.1` … `.3` | backups (every 10 minutes, the oldest drops out) |
| `messapp.laserId` | id of the laser connected last (for automatic reconnecting) |
| IndexedDB `messapp-photos` | photo images (since 0.6); in the project file they are stored under `photoData` |

## Compatibility rules

- Only ever **add** fields, never change the meaning of existing ones. New fields get their default in `migrate()` (model.js).
- For a real format change raise `FORMAT_VERSION` (util.js) and convert old projects on load (see `migrateV5()` as an example). Add a test that loads a project file in the old format (like `tests/e2e/10-migrate-v0.4-project.js`).
