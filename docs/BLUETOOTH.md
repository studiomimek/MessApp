# Bluetooth: Bosch UniversalDistance 50C

Confirmed on the device (Bluefy 3.9.3 on iPadOS 18.7, December 2026). Implementation in `js/laser.js`; a stand-alone test page is in [`tools/bluetooth-test/`](../tools/bluetooth-test/).

## Device

- Advertises without a name, manufacturer data Bosch `0x02A6`, service `0xFDE8`. After the first connection iOS shows a name like "UD 50C x1234".
- Service `FDE8` with exactly one characteristic `02a6c0d2-0451-4000-b000-fb3210111989` (writeWithoutResponse + notify) for sending and receiving. Plus device information `180A`.
- Protocol: Bosch "MT protocol" of its predecessors (LRF command set 2.5.0).

## Frames

- To the device: `C0 cmd len data… crc`. Reply: `status len data… crc` (`00 00 82` = OK, `04 00 C4` = unknown command).
- CRC-8: polynomial `0xA6`, initial value `0xAA`, over all bytes before the checksum.

## Commands

| Command | Bytes | Reply / effect |
| --- | --- | --- |
| AutoSync on | `C0 55 02 01 00 1A` | `00 10` + 16-byte status container; afterwards every measurement taken on the laser itself is sent |
| Measurement from the device (button) | – | `C0 55 10` + 16-byte EDC + CRC. Byte 0 = mode·4 + reference (`06` = length, rear edge), bytes 2–3 measurement number, from byte 4 float32 LE in m |
| Direct measurement | `C0 40 01 <ref> crc` (ref 0 front edge, 2 rear edge) | `00 04` + uint32 LE in 50 µm |
| Beeper on/off | `C0 45 00 D0` / `C0 46 00 58` | |
| Laser on/off | `C0 41 00 96` / `C0 42 00 1E` | |
| Device name | `C0 05 00 C2` | "UD 50C" |
| not supported | remote trigger `86`, battery level `75` | status 4 |

Example from a log: `C0 55 10 06 00 1A 00 D1 00 84 40 …` → length 4.1251 m, rear edge, no. 26.

## Behaviour

- The laser drops the connection when it switches itself off (after a few minutes of inactivity). The app then tries to reconnect by itself for about 90 s (`getDevices`); after that the user has to tap "Laser verbinden".
- Bluefy only supports `requestDevice`, `getDevices`, `getAvailability`, `setScreenDimEnabled` (no background scanning).
- UUIDs arrive upper-case and shortened (`FDE8`) and are normalised. Cancelling the device picker yields error `2`.
- Device picker with the filter `{services: [0xFDE8]}`.

## Testing without a device

`tests/lib/mock-laser.js` replaces `navigator.bluetooth` with a simulated laser that sends real Bosch frames (including the CRC). In a test, `window.__laser.press(3.455)` is the measure button on the device; `window.__laser.sent` lists the bytes the app has written.

## Other devices

Other Bosch lasers of the GLM / PLR / UniversalDistance families use similar frames, but UUIDs and supported commands differ. If you have one, the test page in `tools/bluetooth-test/` shows what the device sends. Please open an issue with the log before changing `js/laser.js`.
