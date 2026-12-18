# MessApp

**Room survey app for the iPad: sketch rooms with the Apple Pencil, measure them with a Bosch laser over Bluetooth, and export to Rhino 8 and PDF.**

MessApp runs in the browser, without installation and without a server. It connects to the **Bosch UniversalDistance 50C** laser rangefinder via Web Bluetooth (on the iPad through the [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) browser). You sketch a room roughly, press the button on the laser, and the measured value lands on the wall you are working on. The app computes the true shape from the measurements and keeps track of what is still missing.

The user interface is currently **German**. Code, comments and documentation are in English.

![Plan with a measured room, dormer, section line and an attached photo](docs/images/plan.png)

| Section through a dormer | 3D view |
| --- | --- |
| ![Section through the room model with knee walls, pitches and a dormer](docs/images/section.png) | ![3D view of a room with a hipped roof and a dormer](docs/images/3d.png) |

## Features

- **Sketch and measure:** freehand or corner-by-corner sketch, straightened automatically; walls, diagonals and angles measured by laser or typed in; least-squares shape solver with a closing-error check ("Raum schließt: Lücke 4 mm").
- **Measure and next:** each laser reading goes to the active field and the app jumps to the next sensible one. Values without a target go to an inbox.
- **Attics and complex rooms:** roof slopes per wall with knee wall, pitch and kinks (mansard), hips, dormers, purlins, collar beams, roof windows, roof thickness, split levels.
- **Built-ins:** interior walls (as polylines), columns, slopes under stairs, floor openings, free objects; deducted from area and volume.
- **Sections and 3D:** true sections through the room model, editable in place; 3D view in which elements can be tapped and edited.
- **Areas:** floor area, volume, areas by clear height and living area according to the German WoFlV.
- **Several rooms and storeys** on an infinite canvas, rooms can be docked to each other with shared doors.
- **Photos:** insert photos, attach them to rooms and walls, dimension on the photo with perspective correction.
- **Export:** Rhino 8 `.3dm` (layers, closed meshes, User Text for Grasshopper) and a PDF survey sheet (plans, sections, area table, dimension list, photos).
- **Offline:** once loaded, everything runs locally; projects are stored in the browser and can be saved as `.messapp.json` files.

## Try it

- **Hosted version:** <https://studiomimek.github.io/MessApp/> (open it in Bluefy on the iPad).
- **Locally:**
  ```sh
  git clone https://github.com/studiomimek/MessApp.git
  cd MessApp
  npm start          # or: python -m http.server 8765
  ```
  then open <http://localhost:8765/>. Without a laser you can type values in; desktop Chrome/Edge can also connect a real laser via Web Bluetooth.

### Supported devices

| | Status |
| --- | --- |
| Bosch UniversalDistance 50C | confirmed |
| Other Bosch lasers (GLM, PLR, …) | not tested; protocol is similar, see [docs/BLUETOOTH.md](docs/BLUETOOTH.md) |
| iPad + Bluefy | main target, confirmed |
| Desktop Chrome / Edge | works (Web Bluetooth on `localhost` or HTTPS) |
| Safari, Firefox | no Web Bluetooth; app works with manual input only |

Web Bluetooth requires HTTPS (or `localhost`).

## Project structure

```
index.html            page skeleton and dialogs, loads CSS and JS in a fixed order
css/                  styles
js/                   the app (classic scripts sharing one global namespace, no build step)
rhino3dm/             rhino3dm.js 8.35.0 for the Rhino export (MIT, by McNeel; do not modify)
docs/                 architecture, data model, Bluetooth protocol, Rhino export, photos/PDF, glossary
tests/                browser tests with a simulated laser (Playwright), fixtures, helper tools
tools/bluetooth-test/ stand-alone page to inspect what a Bosch laser sends
```

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). German domain terms (Kniestock, Pfette, Gaube …) are explained in [docs/GLOSSARY.md](docs/GLOSSARY.md).

## Contributing

Contributions are welcome – bug reports, tests on other devices, translations of the UI, and code. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. In short:

- Open an issue before larger changes.
- Every pull request runs the automated tests; new features and bug fixes come with a test.
- Changes to the laser connection or anything touch-related should also be tried on a real iPad (checklist in the pull request template).

## Roadmap

Ideas that are planned or welcome: language switch for the UI (German/English), support for more Bosch lasers, measuring directly on photos, more export formats. See the [issues](../../issues).

## License

[MIT](LICENSE). The bundled `rhino3dm/` library is © Robert McNeel & Associates, also under the MIT license ([rhino3dm/LICENSE](rhino3dm/LICENSE)).

Bosch and UniversalDistance are trademarks of Robert Bosch GmbH; Rhino is a trademark of Robert McNeel & Associates. This project is not affiliated with either company.
