# Glossary German ↔ English

The app's user interface is German, and so are some stored values, Rhino layer names and User Text keys. This list maps the German terms you will meet in the UI and in the code to the English terms used in the code comments and docs.

| German (UI / data) | English | Notes |
| --- | --- | --- |
| Aufmaß | (building) survey, as-built measurement | the whole job of measuring existing rooms |
| Aufmaßblatt | survey sheet | PDF output (`pdf_sheet.js`) |
| Ablage | inbox | measured values without a target (`P.inbox`) |
| Andocken, angedockt | docking, docked | a room placed against a wall of another room (`r.dock`) |
| Außenraum | outdoor space | balcony, terrace, roof terrace (`r.outside`) |
| Balken | beam | |
| Bezug, Bezugswand, Bezugsecke | reference, reference wall, reference corner | |
| Bodenöffnung | floor opening | stairwell, void (`kind: 'void'`) |
| Brüstung | sill height | `o.sill` |
| Dachfenster, Dachflächenfenster | roof window | `type: 'roofwin'` |
| Dachschräge, Schräge | sloped ceiling, slope | roof slope at a wall (`walls[i].roof`) or slope built-in (`kind: 'slope'`) |
| Dachstärke | roof thickness | |
| Dach teilen | split the roof | adds a kink |
| Decke | ceiling | `r.h` |
| DG (Dachgeschoss), EG (Erdgeschoss), OG (Obergeschoss) | attic, ground floor, upper floor | storey names |
| Diagonale | diagonal | |
| Ecke | corner | corners are labelled A, B, C … |
| Einbau, Einbauten | built-in(s) | interior wall, column, slope, floor opening, object (`r.parts`, `parts.js`) |
| Einstellungen | settings | |
| Fang | snap | |
| Fenster | window | |
| First | ridge | |
| Foto-Ansicht | photo view | `photo_view.js` |
| Fußboden höher/tiefer | floor higher/lower | split level, steps (`r.fz`) |
| Fußpfette, Mittelpfette, Firstpfette | wall plate, middle purlin, ridge purlin | values of `beam.kind` |
| Gaube | dormer | `type: 'dormer'` |
| Gaubendach, Gaubenwand | dormer roof, dormer wall | `ga`, `gh` |
| geschätzt | estimated | shown with `≈` / `~` |
| gesperrt, Schloss | locked, lock | estimate fixed by the user (`src: 'lock'`) |
| Geschoss | storey | `P.floors` |
| Griff | handle | drag handle in the drawing |
| Grundriss | plan, floor plan | |
| Höhenlinie | height line | line of equal clear height under slopes |
| Kehlbalken | collar beam | beam across the room (`dir: 'x'`, `kehl.js`) |
| Kniestock (`hk`) | knee wall | height where the slope starts |
| Knick | kink | change of pitch in a slope (`kinks`) |
| lichte Höhe | clear height | |
| Luftraum | void (open to the storey below) | |
| Maßkette, Maßliste | dimension chain, dimension list | |
| Messen und weiter | measure and next | automatic move to the next field |
| Messwert | measured value | `{v, src, at}` |
| Neigung (`a`) | pitch | in degrees |
| Notiz | note | pen stroke or text |
| Objekt | object | free box or cylinder (`kind: 'obj'`) |
| Öffnung | opening | door, window, dormer, roof window |
| Pfette | purlin | beam parallel to a wall (`r.beams`) |
| Rahmen | marquee | selection rectangle |
| Raum | room | |
| Rückgängig / Wiederholen | undo / redo | |
| Schnellfeld, Schnell-Eingabe | quick entry (field) | `ui_quick.js` |
| Schnitt | section | `r.sections`, view `sec:<id>` |
| Seitenleiste | side panel | |
| Splitlevel | split level | |
| Stift | pen (Apple Pencil) | |
| Stütze | column | `kind: 'col'` |
| Traufwand | eaves wall | |
| Tür, Aufschlag, Anschlag | door, swing, handing | `swing`, `hinge` |
| Unterkante (UK) | underside, lower edge | |
| Unterzug | downstand beam | |
| Walm | hip | |
| Wand, Wandstärke | wall, wall thickness | |
| Werkzeug | tool | |
| WoFlV | WoFlV | German living-space ordinance (Wohnflächenverordnung): full area ≥ 2 m clear height, half 1–2 m, none < 1 m |
| Wohnfläche | living area | |
