# Export to Rhino 8 (.3dm)

The app writes the file directly in the browser with [rhino3dm.js](https://github.com/mcneel/rhino3dm) 8.35.0 (archive version Rhino 8).
The library is in `rhino3dm/` next to `index.html`; if it is missing, the app loads it from jsDelivr or unpkg.
Unit metre, tolerance 1 mm. Origin = lower left corner of all rooms. Every storey lies at its elevation (`elev`).
Since 0.7 every User Text key starts with `A_` (e.g. `A_raum_name`) so it is clear that the value comes from MessApp. The tables below list the keys without the prefix.
Numbers in User Text use a dot (e.g. `3.455`) so scripts can read them directly. In Grasshopper the "User Text" components read the keys.

Layer names and User Text keys are **German** and part of the output format: Grasshopper definitions and scripts rely on them. Don't rename them; add new keys instead. The English meaning is given here and in [GLOSSARY.md](GLOSSARY.md).

## Layers

| Layer | Content |
| --- | --- |
| `Aufmass::<storey>::Raeume` (rooms) | inner outline per room, closed polyline at floor level |
| `Aufmass::<storey>::Raumpunkte` (room points) | since 0.7: one point inside each room with the same User Texts as the outline |
| `Aufmass::<storey>::Raumnamen` (room names) | since 0.7: room name (and no.) as text dot inside the room |
| `Aufmass::<storey>::Oeffnungen` (openings) | windows, doors, dormers as a line on the wall; dormers additionally as outline "Gaube_Umriss"; roof windows as the outline of their projection |
| `Aufmass::<storey>::Einbauten` (built-ins) | since 0.7: interior walls, columns, slopes, floor openings as closed polylines at floor level (since 0.8 interior walls with kinks as one outline) |
| `Aufmass::<storey>::Einbauten_3D` | since 0.7: interior walls and columns as closed meshes, slopes as the rectangle of their underside; since 0.9 objects (box, cylinder) as closed meshes with their name |
| `Aufmass::<storey>::Oeffnungen_3D` | windows and doors in 3D: rectangle on the inner face of the wall (sill to head) as closed polyline and as mesh (2 triangles); roof windows in the roof plane |
| `Aufmass::<storey>::Masse` (dimensions) | dimension chains per wall: chain of openings (inside, 0.30 m) and overall dimension, ticks, text dots (`~` = estimated); diagonals |
| `Aufmass::<storey>::Schnitte` (sections) | section profiles as vertical closed polylines (true section through the room model), purlins additionally as their own cross-section; since 0.8 "<S> Dach aussen" = outer edge of roof, dormer roof and ceiling (roof thickness) |
| `Aufmass::<storey>::Schnitte::Notizen` | notes from the section view, in the vertical section plane |
| `Aufmass::<storey>::Bauteile` (members) | purlins/beams as closed meshes (solid between underside and roof plane), plus the underside as closed polyline; since 0.8 collar beams (across the wall) as a solid per visible piece with underside |
| `Aufmass::<storey>::Hoehenlinien` (height lines) | lines of equal clear height 1.0 / 1.5 / 2.0 m under slopes, at their true height |
| `Aufmass::<storey>::Volumen` (volume) | room volume as one closed mesh per room, dormers included – option in the export dialog |
| `Aufmass::<storey>::Notizen` (notes) | pen notes as polylines, text notes as text dots |
| `<cm>_linieskizze` | option: wall axis per wall (inner edge + half the wall thickness) for a wall generator, layer named by the wall thickness in whole cm; since 0.8 also interior walls (built-in wall) as an axis polyline at the wall centre, extended to the axis of room walls they touch |

## Keys (User Text)

**Room** (polyline on `Raeume`)

| Key | Content |
| --- | --- |
| `raum_name`, `raum_nr`, `nutzung`, `geschoss`, `app_id` | room name, number, use, storey, id |
| `flaeche_m2`, `umfang_m` | floor area and perimeter of the inner outline |
| `hoehe_m` | greatest clear height |
| `kniestock_m`, `neigung_grad` | knee wall and pitch of the first wall with a slope |
| `daecher` | all slopes as text, e.g. `A-B: Kniestock 1.000 m, 45.0 Grad, Knick 2.100 m / 20.0 Grad` (`~` = estimated) |
| `decke_m` | ceiling / collar beam level, if measured |
| `pfetten` | list of purlins with their wall |
| `volumen_m3` | room volume with slopes and dormers, purlins subtracted |
| `wohnflaeche_woflv_m2` | living area according to WoFlV § 4 (≥ 2 m full, 1–2 m half, < 1 m not counted) |
| `flaeche_ab_2m_m2`, `flaeche_ab_1_5m_m2`, `flaeche_1m_bis_2m_m2`, `flaeche_unter_1m_m2` | areas by clear height (only with slopes) |
| `werte_geschaetzt` | `ja` (yes) if pitch, knee wall or height are not measured yet |
| `offene_masse` | list of dimensions not measured yet |
| `quelle` | app version, date, number of laser/manual values |
| `angedockt_an`, `andock_wand`, `nachbar_wand`, `wandstaerke_zum_nachbarn_m`, `lage_aus` | only for docked rooms |
| `flaeche_umriss_m2`, `einbauten_abzug_m2`, `flaeche_netto_m2`, `einbauten` | since 0.7, with built-ins |
| `aussenraum`, `wohnflaeche_faktor` | since 0.7, for outdoor spaces (balcony, terrace) |
| `fussboden_hoehe_m`, `fussboden_versatz_zum_geschoss_m` | since 0.8: floor level (storey + offset for split level or steps); outline, point and volume lie at this level |

**Opening** (line on `Oeffnungen`)

`typ` (Tuer, Fenster, Gaube = door, window, dormer), `raum_name`, `raum_id`, `wand`, `breite_m`, `hoehe_m`, `bruestung_m` (sill), `abstand_m`, `bezug_ecke`, `abstand_gemessen` (ja, gesperrt, nein, aus Nachbarraum = yes, locked, no, from neighbouring room); door: `aufschlag` (innen/aussen = swing in/out), `anschlag` (DIN links/rechts = handing); shared door: `gleiche_tuer_wie`, `gleiche_tuer_id` or `verbindet_mit_raum`; dormer: `gaube_wandhoehe_m`, `gaube_dachneigung_grad`, `gaube_tiefe_m`, `gaube_knicke`, `app_id`.

**Roof window** (outline on `Oeffnungen`, since 0.7): `typ` Dachfenster, `wand`, `breite_m`, `laenge_schraege_m`, `unterkante_m`, `oberkante_m`, `unterkante_gemessen`, `abstand_wand_waagrecht_m`, `tiefe_grundriss_m`, `neigung_grad`, `abstand_m`, `bezug_ecke`, `abstand_gemessen`, `app_id`.

**Built-in** (since 0.7, `Einbauten` and `Einbauten_3D`): `typ` (Innenwand, Stuetze, Schraege, Bodenoeffnung = interior wall, column, slope, floor opening), `name`, `raum_name`, `raum_id`, `bezug_wand`, `bezug_ecke`, `abstand_laengs_m`, `abstand_wand_m`, `laenge_laengs_m`, `tiefe_quer_m`, `grundflaeche_m2`, `hoehe_m` (wall/column, otherwise "bis Decke" = up to the ceiling), `unterseite_hoehe_anfang_m`, `unterseite_hoehe_ende_m` (slope), `flaeche_abgezogen`, `geschaetzt`, `app_id`. Interior wall since 0.8 additionally: `staerke_m`, `stuecke`, `laenge_gesamt_m`, `stuecke_laenge_m`, `stuecke_richtung_grad` (per piece, separated by `;`; direction in degrees to the reference wall). Object (since 0.9, `typ` Objekt, the solid is named like the object): `objekt_name`, `form` (Quader, Zylinder = box, cylinder), `hoehe_m`, `hoehe_ueber_boden_m`, `oberkante_m`, `abzug` (ja/nein). For interior walls `abstand_laengs_m`/`abstand_wand_m` refer to the start of the line.

**Room point** (`Raumpunkte`): like the room. **Room name** (`Raumnamen`): `raum_name`, `raum_nr`, `raum_id`.

**Section** (polyline on `Schnitte`)

`schnitt_name`, `raum_name`, `raum_id`, `von_wand`, `bis_wand`, `winkel_zur_wand_grad`, `breite_m`, `max_hoehe_m`, `decke_m`, `kniestock_links_m`, `neigung_links_grad`, `kniestock_rechts_m`, `neigung_rechts_grad` (values of the walls at the ends), `gaube_links`, `gaube_rechts`, `pfetten` (number of visible ones), `app_id`.

**Purlin** (solid and underside on `Bauteile`, cross-section on `Schnitte`)

`typ` (Pfette, Fußpfette, Mittelpfette, Firstpfette, Balken, Unterzug), `name`, `raum_name`, `raum_id`, `wand` (the wall it runs parallel to), `unterkante_m`, `abstand_wand_m`, `breite_m`, `geschaetzt` (list of values still estimated), `app_id`; the solid additionally `geschlossen`, `volumen_m3`.
Collar beam (since 0.8, across the wall): `typ` Kehlbalken, `richtung` "quer zur Wand", `wand`, `unterkante_m`, `abstand_laengs_m`, `abstand_ab_ecke`, `breite_m`, `hoehe_m`, `geschaetzt`; the solid additionally `laenge_m`.

**Dimension chain** (`Masse`): `wand`, `laenge_m`, `gemessen` (ja, gesperrt, nein (geschaetzt)), `raum_id`.
**Height line**: `hoehe_m`, `raum_name`, `raum_id`. **Volume**: `volumen_m3`, `geschlossen`, `werte_geschaetzt`, `raum_id`, `gauben`; with purlins the mesh is built up to the roof plane (`pfetten`: not subtracted, `volumen_abzueglich_pfetten_m3`).
**Window/door 3D**: `typ`, `raum_id`, `app_id`.
**Wall axis**: `raum_name`, `wand`, `wandstaerke_m`, `app_id` (for interior walls `wand` = name of the built-in, `app_id` = built-in). **Outer roof edge** (section, since 0.8): `schnitt_name`, `raum_id`, `dachstaerken_m`.

Document texts: `messapp_projekt`, `messapp_version`, `messapp_export`.

## Notes

- rhino3dm.js cannot create real Rhino dimensions (LinearDimension); hence lines and text dots.
- Meshes (volume, purlins) are closed (`Volume` works in Rhino) and flat shaded: vertices are stored separately per planar face, with normals per face (otherwise the display looks glossy/"metallic"). `IsClosed` stays true.
- The roof surface follows from the slopes of all walls (knee wall, pitch, kinks per wall); sections are only views of it.
- `tests/tools/check_3dm.py` prints layers, User Text and whether meshes are closed: `pip install rhino3dm`, then `python tests/tools/check_3dm.py tests/output/out8.3dm`.
