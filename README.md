# LiDAR Lens

> **Not a programmer? Start with [Read me first](READ-ME-FIRST.md):** how to get a LiDAR Lens for your own area with an AI helper, in four plain steps, with the costs and the two rules.

A lightweight web viewer for 1 m LiDAR terrain models, built for spotting and checking earthworks (barrows, lynchets, enclosures, dew ponds, pits, hollow ways). It's a "lens" you drag over an aerial photo. Inside it you see the ground model in a choice of visualisations: hillshade, multi-direction hillshade, slope, local relief model, sky-view factor, red relief and more. It also has:

- **Go to**: grid ref, easting/northing, lat/long, postcode or place, plus *Use my location*.
- **What's here?**: click a spot to see measurements of the ground there from the 1 m DTM (relief, size, roundness, orientation, edge steepness, slope), a short neutral description generated from those numbers, and nearby open records (Historic England scheduled monuments, listed buildings, aerial mapping, OpenStreetMap) with source and date. It does not guess what a feature is. Config: `toolName`, `showGuess` (default `false`; a private build can set `true` to add a collapsed heuristic pointer), `recordSources`.
- **Backgrounds and overlays**: aerial photo, OpenTopoMap, historic OS maps (National Library of Scotland: 25-inch, six-inch, one-inch) with opacity, and public rights of way where the council's data is open. All configured per area.
- **3D view** (key D): lifts the ground inside the lens out as a block you can turn, zoom and light, draped with whatever the lens is showing, and saves it as GLB (Blender, 3D viewers) or STL (3D printing). Heights come from the same tiles the lens already has. `site/view3d.js` is a separate deferred script that adds its own button and dialog; three.js (`site/vendor/three3d.js`, rebuilt with `npm run build:three3d`) loads only when the view opens.
- **View from here** (key E): click a spot and the ground that can be seen from eye height (1.5 m) is marked on the map, with the skyline drawn all the way round and its height charted against bearing. Bare ground to 10 km, with Earth curvature and standard refraction. **Far horizon**, a button in that panel, extends the skyline to 200 km and marks named hills and landmarks. It loads its own script, worker and coarse tiles only when pressed. In the 3D view, **Sky** adds a dome round that viewpoint: the swept skyline, the Sun, Moon and stars for any date from 4500 BC, solstice and lunar standstill paths, rising and setting found against the real skyline (first gleam, half orb, full orb), and a standing view from the spot.
- **Field mode** (`?ui=field`, `site/field.js`): a phone screen for finding a feature outdoors. Set a target, follow the GPS distance and bearing (with an optional compass arrow), tap *What is it?* on arrival. Four views (Hillshade, Combined VAT, old OS map, aerial); the target is kept in the link; installs to the home screen as "LiDAR Field" (`site/icons/field.webmanifest`). *Lab* is the full research view.
- **Elevation profile**, share links, keyboard shortcuts, and a mobile-friendly layout.

Everything is static files: the viewer, terrain tiles as lossless WebP (Terrarium encoding) and small JSON layer chunks. They can be hosted on a Cloudflare R2 bucket behind a tiny Worker, which can password-protect the site or serve it publicly. A county-sized site (~3,800 km², ~142k tiles, ~3.2 GB) fits inside Cloudflare's free tier.

## Live sites

| Site | Config | What |
|---|---|---|
| https://lidarlens.sarsen.org/ | `gb/config.js` | Production: Britain and Ireland. England (EA), Wales (Welsh Government) and Scotland (Scottish Remote Sensing Portal) 1 m LiDAR fetched live, Irish open LiDAR where surveyed, GEM-15 in the gaps, EMODnet seabed offshore. Built and deployed as described in [gb/README.md](gb/README.md). |
| live-test | `gb/config-live-test.js` | Where changes are trialled before production. |
| https://timdaw37.github.io/lidar-lens/ | `configs/england.js` | Live mode for England and Wales only. See *Live mode* in [PROTOCOL.md](PROTOCOL.md). |
| https://lidar-lens-public.tim-daw.workers.dev/ | `configs/wiltshire.js` | The original county build: pre-made tiles in R2. |
| Wiltshire live-test (not deployed from this repo) | `configs/wiltshire-live-test.js` | Same bucket, prefix `public-live-test/`, Worker `lidar-lens-public-live-test`. Deploy notes: [worker/wiltshire/DEPLOY.md](worker/wiltshire/DEPLOY.md). |

**Live mode** means nothing is built or uploaded for the terrain: `site/live-sw.js`, a service worker, makes each tile on demand from the national LiDAR services and keeps what it has made in the browser's Cache Storage. For the GB site, `gb/make_sw.mjs` (called by `scripts/build_site.mjs`) adds the Scotland, GEM-15, seabed and country-routing code to it. LiDAR blocks for England and Wales come through a caching relay (`gb/relay/`, a Cloudflare Worker), so a block one visitor has fetched costs the source nothing for the next; if the relay fails the service worker goes to the EA directly.

## Outside requests have time limits

Every request to an outside source has a time limit, so one slow or dead source cannot leave a tile, a search or a record card loading for ever.

- **Page:** `fetchT(url, init, ms)` in `site/compat.js` (loaded first) aborts after `ms`, body included, and still honours a caller's own cancel signal. Searches 10 s; records and layers 15 s; static files 30 s; LiDAR tiles 90 s as a backstop, because the service worker has its own limits.
- **Service worker:** `fetchT` in `site/live-sw.js`: a LiDAR block 25 s, a record query 15 s, a static file 30 s; Scottish range reads 20 s per try; the shared tile cache 45 s. A relay that times out is not asked again for that block: the worker goes straight to the EA.
- **Workers:** the relay gives the EA 15 s (under the browser's 25 s, so the browser can still try the EA itself) and the Welsh COG 10 s per range read; Geograph 8 s; Scottish range reads in the GB Worker 20 s per try.
- Not yet covered: the Irish LiDAR pack reads in `gb/gem15-route.js` and the Irish town and SMR files in `site/tools.js` and `site/lens.js`.

Use `fetchT` (or `AbortSignal.timeout` in Workers) for any new request. `tests/time-limits.test.mjs` hangs the relay and the shared tile cache and checks the lens still loads from the EA.

## Repository layout
| Path | What |
|---|---|
| `site/` | Viewer: `index.html`, `compat.js` (old-browser shims, `fetchT`, fault report), `lens.js` (WebGL renderer, lens, profile), `tools.js` (OS grid, Go to, What's here?), `ui.js` (help, shortcuts, status), `layers.js` (data layers), `field.js` (Field mode), `view3d.js` (3D view), `viewshed.js` (View from here), `live-sw.js` (live-mode service worker), `vendor/` (Leaflet, three.js) |
| `configs/` | One config per area. `wiltshire.js` is a worked example; `example.js` is a template. Copy one to `site/config.js` |
| `scripts/build_tiles.py` | EA LiDAR Composite DTM 1 m (WCS) → Terrarium WebP XYZ tiles z8–17 for an area polygon; resumable |
| `scripts/build_site.mjs` | Production build: minified, hashed, long-cached bundle in `dist/` |
| `tests/` | Playwright checks, one file per feature (see *Tests* below) |
| `gb/` | The Britain and Ireland site: configs, service-worker routes (`gb-route.js`, `scot-shell.js`, `gem15-route.js`, `seabed-route.js`), `make_sw.mjs`, the GB Worker (`gb/worker/`) and relay (`gb/relay/`), data builders. See [gb/README.md](gb/README.md) |
| `relay/` | The England and Wales LiDAR relay (same code as `gb/relay/`) |
| `scripts/build_layer_chunks.py` | Open records + context → 5 km chunks for *What's here?* |
| `scripts/fetch_arcgis.py`, `scripts/extract_osm.py` | Download ArcGIS REST layers (NHLE, HE aerial mapping) and OSM features |
| `scripts/build_ostn_grid.py` | Small OSTN15 correction grid for accurate OS grid refs in the browser |
| `scripts/upload_r2.py` | Upload the built site to R2 (or use rclone) |
| `worker/` | Cloudflare Worker serving the bucket, with optional password |
| `PROTOCOL.md` | Step-by-step guide to building one for your own county |
| `LESSONS.md` | What we learnt testing shape heuristics against recorded features |

## Quick start
See **[PROTOCOL.md](PROTOCOL.md)**. In short: build tiles, build layers, copy a config, upload to R2, deploy the Worker.

## Tests

Each `tests/*.test.mjs` opens a site in headless Chromium and prints PASS/FAIL lines. Most take a site URL and an optional `dist/` folder, so a build can be checked against live tiles and records before it is deployed:

```
npm ci && node scripts/build_site.mjs gb/config.js     # build into dist/
cd tests && npm i && npx playwright install chromium
node field4.test.mjs https://lidarlens.sarsen.org/ ../dist
```

`npm run check:gb-viewer` confirms a build reproduces the assets production serves; its expected hashes are updated only when a new build is deployed. GitHub Actions (`.github/workflows/checks.yml`) builds every config, syntax-checks the Workers and runs a small set of tests on each pull request.

## Browser support

Current Chrome, Edge, Firefox (incl. ESR), Safari and Samsung Internet. Rendering uses WebGL2 with float textures; without it the viewer switches to a slower canvas renderer (all modes still work), and if a device can't draw at all it says so and keeps the background maps, Go to and records working. LiDAR tiles are lossless WebP, so Safari before 14 (iOS 12–13) shows the maps but not the LiDAR, with a message.

## Data and licences
- Code: MIT (see LICENSE). Leaflet: BSD-2-Clause.
- Terrain: Environment Agency LiDAR Composite DTM, Open Government Licence. Scotland: Scottish Remote Sensing Portal DTMs, OGL (surveys under non-commercial terms are left out). Seabed: EMODnet Digital Bathymetry (DTM 2024). Ireland and GEM-15: see [gb/README.md](gb/README.md). Wales (live Lens): Welsh Government LiDAR DTM 1 m, OGL; Cadw Designated Historic Asset GIS Data and RCAHMW National Monuments Record of Wales (Coflein), OGL. Historic England NHLE and Aerial Investigation & Mapping data: OGL. OpenStreetMap: ODbL. OS OpenMap Local: OGL. Historic OS maps: National Library of Scotland, CC-BY. OpenTopoMap: CC-BY-SA. Wiltshire rights of way (example): Wiltshire Council, OGL v3.0, contains OS data © Crown copyright.
- **Local Historic Environment Records (HERs) are not included and generally have no open licence.** Linking to HER and Heritage Gateway records is fine; republishing HER data is not without permission. Ask your HER.
- The analysis lessons credit the Wiltshire and Swindon Historic Environment Record (© Wiltshire Council). No HER data is in this repository.

## Responsible use
LiDAR reveals unrecorded sites. Please don't publish lists or maps of possible new sites. Report them to your HER instead. Nighthawking (illegal metal detecting) is a real risk. Most land is private, and scheduled monuments are protected by law.

By Tim Daw. Issues and pull requests welcome.

## Models index (Tim's detailed Wiltshire models)
`site/models.json` lists each model: `title`, `url`, `job`, `description`, `geometry` (OSGB `point` [E,N] or `bbox` [W,S,E,N], plus WGS84 `latlng`/`latlngBounds`), `scope` (`site` = drawn on the map, `county` = "Wiltshire-wide" list), `approx` (location set by hand) and optional `group`.
- **Add a model:** add one entry with its OSGB point or bbox, then run `python scripts/models_wgs84.py` to fill the WGS84 fields.
- **Combine models:** models at the same spot are grouped automatically: one card lists every box that contains the click, plus point models within 300 m (point models that close share one numbered pin).
- `site/models.js` draws the layer, the card and the searchable list; `scripts/build_site.mjs` bundles it and copies `models.json` into `dist/`.
