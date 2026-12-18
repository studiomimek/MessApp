# Photos and survey sheet (PDF)

Since version 0.6; photos on walls and in sections since 0.7. Photos are inserted onto the canvas (similar to whiteboard apps), annotated and dimensioned; the survey sheet with plans, sections and an area table is exported as PDF.

## Usage

The UI is German; the button and menu labels are quoted as they appear in the app.

**Inserting a photo:** the tool "Foto" opens the iPad picker (take a photo, photo library, files; several at once are possible). The photo appears in the plan to the right of the selected room and belongs to it, i.e. it moves along when the room is moved or docked. Tap to select a photo, tap again to open it. A selected photo can be dragged; the handle at the bottom right resizes it. On the right: label, assignment to a room and a wall, "Im Aufmaßblatt zeigen" (show on the survey sheet), delete (undo is possible).

**Photo on a wall (since 0.7):** if a wall is selected when using the "Foto" tool, the photo is attached to this wall and placed outside in front of it. The card of a selected wall shows "Fotos zu Wand B–C" with previews and "öffnen", and the button "+ Foto zu dieser Wand". On the card of a photo the wall can be changed under "Zu Wand" ("– ganzer Raum –" = whole room only). A wall photo keeps its position relative to the wall: it moves along when the room is moved, rotated or docked or when the wall length changes, and stays on its wall when corners are inserted; when a corner is deleted it belongs to the merged wall. A thin dashed line connects it to the middle of the wall; when the photo is selected, the wall is highlighted. Label "F2 · Wand B–C".

**Photo in a section (since 0.7):** in a section the toolbar also has "Foto". The photo then lies in the section (next to the profile), belongs to the room of the section and does not appear in the plan. Select, drag, resize and open as in the plan; dragging a photo that is not selected pans the view. The photo view then has the tab of the section and "Zurück: Schnitt S1".

**Photo view** (tools on the left):
- **Strecke (segment):** drag on the photo. If there is no reference yet, the segment becomes the target of the next laser value; the scale follows from it. Further segments are converted by the app (≈, italic). Every segment can also be measured (tap the field on the right, then the laser).
- **Bezug (reference):** tap the 4 corners of a rectangle with known dimensions (window, door, tiled area; any order, press and drag for precise placement, a magnifier shows the point). Then measure the width (top edge) and height (right edge). The app rectifies the photo for this plane: segments in the same wall photographed at an angle are converted correctly too. A green grid shows the rectified area for checking. A measured segment in the same plane is checked against the reference ("Kontrolle über den Bezug: 1,00 m, passt").
- **Stift, Text, Radierer (pen, text, eraser):** sketches and labels in 6 colours. The eraser only deletes sketches and texts; to delete dimensions tap them with "Auswahl" and use "… löschen" at the bottom.
- **Auswahl (select):** tap a mark, drag points (with magnifier); a selected mark can be moved as a whole.
- Two fingers pan and zoom; with an Apple Pencil the pen draws and a finger pans (as in the plan).

Limits: the conversion only applies to points in the same plane as the reference (or, with a reference segment, only for surfaces photographed straight on). It is an estimate and does not replace measuring. Lens distortion (wide angle) is not corrected, so place the reference and segments near the centre of the image.

**Survey sheet:** menu → "Aufmaßblatt als PDF". Choose object/address, author, paper (A4/A3 landscape), scale (fit, 1:50, 1:100; applies to plans and sections) and content:
- **Plan per storey:** wall band, inner outline, wall dimensions (measured bold, computed italic, estimated grey with ~), windows (width/height and sill height outside), doors with swing, dormers, locked distances as dimension lines, diagonals, section lines with viewing direction, purlins (dash-dotted, with underside), height lines 1.0/1.5/2.0 m, notes, room name with area and living area or clear height, scale bar. Scale: the largest of 1:20 … 1:500 at which the storey fits.
- **Sections:** all sections of the visible rooms as the true section, as in the app (`sectionProfile`): ceiling with slopes and kinks, dormers, cut walls with windows and doors (sill, height), purlins in cross-section, knee wall, pitches, kink heights, ceiling, underside/distance/width of the purlins, width from the plan, position of the kinks, height lines 1.0/2.0 m, notes in the section. Common scale 1:50 (or 1:100 if chosen), smaller only if a section would not fit otherwise; several sections per page. In the plan, arrows at the section line show the viewing direction.
- **Area table:** per room floor area, perimeter, clear height, areas by height, living area according to WoFlV, volume, status (measured walls, does not close, roof estimated); totals per storey and overall.
- **Dimension list:** all measured values per room with their origin (laser, typed, computed, estimated) and time.
- **Photos:** two per page with all marks as vector graphics and the list of segments. Below each photo it says what it belongs to ("Raum: Bad · Wand A–B" or "Schnitt S1 · Bad").
- **References to the photos (since 0.7):** wall photos appear as the short label "F2" in the wall band (next to the openings), room photos as the line "Foto F1" with the room name, section photos as "Foto F3" in the heading of the section.

Like the Rhino export, the file is passed on via "Teilen" (share: AirDrop, Files) or "Herunterladen" (download).

## Files

| File | Purpose |
| --- | --- |
| `js/pdf_writer.js` | small PDF writer without a library: pages in mm (y down), lines, areas, arcs, opacity, text in Helvetica (WinAnsi, umlauts, °, ², –), JPEG images embedded unchanged, content compressed with `CompressionStream` |
| `js/photo_store.js` | images in the IndexedDB `messapp-photos` (key photo id, value `{full, thumb, w, h}`), downscaling to 2400 px (JPEG 0.86) and preview 480 px, loading for drawing, images in the project file, clean-up of unused images |
| `js/photos.js` | photos in the plan and in sections: "Foto" tool, position relative to room/wall, drawing, hit testing, drag/resize, card in the side panel, photos of a wall, project file with images |
| `js/photo_view.js` | photo view: separate canvas `#pv` on top of `#cv`, tools, side panel, measurement fields `p:`, rectification (homography from 4 points), magnifier |
| `js/pdf_sheet.js` | dialog and layout of the survey sheet |
| `css/photos_pdf.css` | styles for the above |

Load order in `index.html`: after `export_rhino.js`, before `app.js`: `pdf_writer.js`, `photo_store.js`, `photos.js`, `photo_view.js`, `pdf_sheet.js`.

## Data model

```js
P.photos = [{
  id, n,                    // n = running number (F1, F2 …)
  name, floor, room,        // room = room the photo belongs to (or null)
  wall,                     // since 0.7: wall index in the room (or null = whole room)
  sec,                      // since 0.7: id of the section if the photo lies in a section (otherwise null)
  p: [x, y], rel: [u, v],   // centre in the plan (m), with sec: [t, z] in section metres;
                            // rel: with wall = along the wall from the wall centre (u) and outwards (v),
                            //      otherwise position relative to the room centre; null without room
  w, ar,                    // width in the plan (m), aspect ratio height/width
  iw, ih,                   // pixel size of the stored image
  at, pdf,                  // timestamp, show on the survey sheet
  marks: [                  // coordinates in image pixels (y down)
    {id, t: 'line', a, b, len: Value|null},
    {id, t: 'rect', q: [4 points: top left, top right, bottom right, bottom left], w, h: Value|null},
    {id, t: 'pen', pts, c, w},
    {id, t: 'text', p, text, c, size}
  ]
}]
P.sheet = {addr, by, paper: 'A4'|'A3', scale: 'auto'|'50'|'100', plans, secs, table, list, photos}   // survey sheet settings
```

`P.photos` and `P.sheet` are created when needed (older projects don't have them; `wall`/`sec` are missing in projects from 0.6 and count as null). In the project file `.messapp.json` the images are also stored under `photoData: {<photo-id>: 'data:image/jpeg;base64,…'}`; when opening, they move into IndexedDB and `photoData` is removed. The browser (`localStorage`) only holds the metadata, so undo works for photos too. Unused images are deleted 8 s after start-up (if neither the project, the history nor a backup references them).

Measurement fields: `p:<photo>:<mark>:len` (segment), `p:<photo>:<mark>:w|h` (reference rectangle). Like all others they go through `field()`, so laser, inbox, manual entry and "measure and next" (width → height) work without special cases.

## Computation

- **Scale:** median of metres per pixel over all measured segments (only without a reference rectangle).
- **Rectification:** homography (3×3, 8 unknowns) from the 4 rectangle corners onto `[0,0] [W,0] [W,H] [0,H]`, solved by Gaussian elimination. Length of a segment = distance of the mapped end points. With several reference rectangles, the one containing the middle of the segment applies, otherwise the nearest.
- Test `tests/e2e/13-photos-pdf-sheet.js`: synthetic wall photo in strong perspective, reference 1.00 × 1.25 m; the 1.00 m segment gives 1.000 m, a diagonal segment of 2.625 m gives 2.625 m.

## Hook points in other files

All marked with `// [Photos]` so they can be found during refactoring:

| File | Place | Purpose |
| --- | --- | --- |
| `draw_base.js` | `drawNow()` at the start | draw the open photo view instead of the plan |
| `draw_base.js` | `fitPlan()` | include photos when fitting (plan only) |
| `draw_plan.js` | `drawPlan()` before `drawNotes()` | photos in the plan |
| `input.js` | `hitPlan()` after the rotation handle | photos lie above the rooms |
| `input.js` | start of drag / `pointermove` | `startPhotoDrag` (select first, then drag), `photoDragMove` |
| `input.js` | tool "Geschoss verschieben" (move storey) | loose photos (without a room) move along |
| `input.js` | `tapSelect()` at the start | select or open a photo |
| `ui_tools.js` | `renderTools`, `renderTabs`, `setTool('photo')`, `setView`, `renderAll` | photo tools, tabs, camera/library, closing the view, bottom bar |
| `ui_tools.js` | `SEC_TOOLS` | since 0.7: `'photo'` also in sections |
| `ui_panel.js` | `renderPanel()` | side panel of the photo view and card of a selected photo; since 0.7 also in the section branch (`photoSel()` → `photoCard`, otherwise `secPanel`) |
| `ui_panel.js` | `detailCard()` for walls | since 0.7: `photoWallHtml(r, i)` at the end (photos of this wall, "+ Foto zu dieser Wand") |
| `draw_section.js` | `drawSection()` before `drawNotes()` | since 0.7: `drawPhotosSection(s, pr)` |
| `input.js` | `pointerdown` in a section | since 0.7: `G.hit = photoHitSection(p)` before the note hits |
| `input.js` | `pointermove`, section, after `G.sh` | since 0.7: hit `photo` → `G = startPhotoDrag(h, G.p0)` (returns `{kind: 'panSec'}` for a photo that is not selected) |
| `input.js` | `onTap()` in a section | since 0.7: `photoTapSection(p)` first, `true` = done |
| `ui_edit.js` | end of `shiftRefs(r, i, d)`, `deleteCorner()` after the purlins | since 0.7: `photosShiftWalls(r, i, d)`, `photosDeleteCorner(r, i, n)` (update the wall index of wall photos) |
| `fields.js` | `field()`, `nextField()` | paths `p:` |
| `app.js` | `saveProjectFile()`, `openProjectFile()` | images in the project file |
| `index.html` | `<link>`, `<script>`, quick guide | loading the files |

The "Foto" tool (`TOOLS`, `IC.photo`) and the menu item "Aufmaßblatt als PDF" are registered by `photos.js` and `pdf_sheet.js` themselves.
