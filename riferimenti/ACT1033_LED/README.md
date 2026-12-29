# ACT1033_LED

Control a BK-Light 64×16 BLE LED panel from the web or from a PC, with the same features and the same GIF pipeline:

- **Web** ([`web/`](web/), GitHub Pages): a static control page that renders content in the browser and sends it to the panel
  over Web Bluetooth, or uploads it to your own Cloudflare Worker.
- **Cloudflare Worker** ([`cloudflare/`](cloudflare/)) with a D1 database: stores the rendered picture per panel, protected by
  tokens (write token per panel, read token, admin token). A per-minute cron job can also render the next public-transit
  departures for a stop (enable it from the control page's *Departures* tab).
- **ESP32 client** ([`esp32-client/`](esp32-client/), C++/PlatformIO): thin relay firmware. It polls the Worker for the ready-made
  PNG/GIF (304 if unchanged) and forwards it to the panel over BLE; it does no rendering.
- **Python on a PC** ([`python/`](python/)): command line `act1033 …` or an importable library, talking BLE through bleak.

```
 control page ──Web Bluetooth──────────────────────────▶ BK-Light panel
 (GitHub Pages) ──PUT──▶ your Worker + D1 ◀──GET── ESP32-C3 client ──BLE──▶ BK-Light panel
 PC: act1033 (Python) ──────────BLE────────────────────▶ BK-Light panel
```

Start with [cloudflare/README.md](cloudflare/README.md); API in [docs/RENDER_API.md](docs/RENDER_API.md).

The renderers are intentionally identical: the same text, seed and settings produce the same animation from the web page and
from Python (checked by comparing frame hashes). The animation is stored inside the panel and keeps playing after the sender
disconnects.

## What you can show

- the two built-in demo animations,
- your own 64×16 GIF (the Python tool can re-encode other GIFs with `--fix`),
- scrolling / static / blinking text with a 5×7 pixel font (Polish letters included) or a 10×14 variant,
- Conway's Game of Life on a 32×8 grid of 2×2 px cells, with the file size computed live and an automatic trim to
  the 64 KB limit.

## Quick start

**Python (Windows, no extra hardware):**

```powershell
cd python
python -m venv .venv
.venv\Scripts\pip install -e .
.venv\Scripts\act1033 scan
.venv\Scripts\act1033 text "Hello" --color 00ff00
```


## Repository layout

```
ACT1033_LED/
├── esp32-client/  thin relay firmware (PlatformIO, Arduino, NimBLE): downloads PNG/GIF from the Worker, sends it over BLE
├── web/           static control page (JavaScript, Web Bluetooth, PWA)
├── cloudflare/    Cloudflare Worker (TypeScript, wrangler): universal PNG/GIF renderer
├── python/        act1033led package + CLI (bleak, optional Pillow) and offline tests
└── docs/          PROTOCOL.md (BLE protocol), RENDER_API.md (Worker API), API_GUIDE.md (Wrocław transit API)
```

## Status

| Area | State |
|---|---|
| Python → panel over BLE on Windows 11 (bleak, Python 3.11) | **verified on hardware**: handshake, 3-segment upload, panel confirmed |
| Python protocol/render/ESP-client code | 14 offline tests pass (framing, LZW round-trip through Pillow, Life determinism, fake-ESP HTTP) |
| Python ↔ web page parity (Game of Life frames for the same seed) | verified (frame hashes match) |
| Text rendering on the real panel | encoder verified with Pillow; appearance on the panel not confirmed |

## License

[MIT](LICENSE). The BLE protocol notes in [docs/PROTOCOL.md](docs/PROTOCOL.md) were worked out from the open-source BK-Light
project and from testing on a real panel (tested panel: 64×16, `LED_BLE_xxxxxxxx`, ACT1025 variant).
