# LiDAR Lens - Great Britain (production)
Worker `lidar-lens-gb` (https://lidar-lens-gb.tim-daw.workers.dev), viewer files under `gb/` in R2 bucket `lidar-lens-scotland`.
Relay `lidar-lens-gb-relay` (copy of relay/, allows lidar-lens-gb, lidarlens.sarsen.org). One-way tile cache (GET/HEAD only, Worker-built) under `gb-live-test/tc/w1/` (Scotland) and, since the zero-height fix of 15 Nov 2026, `gb-live-test/tc/w2/` (England and Wales), 100 GB cap over the tiles still read, cron stats every 6 h.
lidarlens.sarsen.org (GitHub Pages) redirects here; the previous England & Wales site is tag `gh-pages-ew-20261104`.
`lidar-lens-scotland` redirects here (scotland-redirect/; upload route kept).

## Viewer source (live page, 8 Nov 2026)

The viewer that is deployed under `gb/` was recovered from `/workspace/lidar-scotland/live/viewer` (filesystem mtimes 6 Nov 2026, Europe/London; not by themselves proof of what was uploaded). Those non-minified files are now `site/index.html`, `site/lens.js`, `site/tools.js`, `site/ui.js`, `site/layers.js` and `scripts/build_site.mjs`. `site/live-sw.js`, `site/compat.js` and `site/models.js` were already the same bytes. The generated production service worker in that recovery (69,551 bytes, SHA-256 `7405d85b2454a5b1eb0f479ad34c65f426bb8a54626dd72feecf2a2016982a3d`) matches `https://lidarlens.sarsen.org/live-sw.js` and is produced from files already in this tree (`site/live-sw.js`, `gb/make_sw.py` substitutions, `gb/worker/src/scot-core.mjs` without its export line, `gb/scot-shell.js`, `gb/gb-route.js`).

`gb/config.js` is the config that is live on production (`assets/config.93c04c53.js` since 9 Nov 2026; before that the same bytes as `assets/config.198ea3a0.js`).

`gb/config-live-test.js` is the config live on the test Worker `lidar-lens-gb-live-test` (SHA-256 `a02cae18df35d633340bf2b1aa30d298def06752d04c317e75a6c34adc3c7301`; the test page asks for `assets/config.a02cae18.js`, so it was uploaded straight from the build). Checked 8 Nov 2026: `node scripts/build_site.mjs gb/config-live-test.js` reproduces the test site's `index.html`, `app.2cac7a32.js`, `app.6c9e6941.css`, `compat.912d81c4.js` and config byte for byte. It differs from `gb/config.js` only in "(live TEST)" labels and comments, `geographApi:null` (its comment says the test Worker has no Geograph key; that is out of date: null falls back to the same-origin `api/geograph`, and on 8 Nov the test Worker returned photos, so it now has `GEOGRAPH_KEY`) and a "TEST." data note; the test service worker differs only in using the `lidar-lens-gb-relay-test` relay. Use it for test builds only. Never copy it over `gb/config.js`.

Rebuild (esbuild 0.28.2, already pinned in `package-lock.json`; an older ancestor lockfile from `/workspace/lidar-lens-public` pins the same esbuild and was not substituted):

```
npm ci
node scripts/build_site.mjs gb/config.js
```

That writes `dist/assets/app.2cac7a32.js`, `dist/assets/app.6c9e6941.css` and `dist/assets/compat.912d81c4.js`, byte-identical to the live site. `npm run check:gb-viewer` rebuilds in a temp directory and fails if those hashes change, if `gb/config.js` changes, or if `tidyUI`, `measureOnDemand`, `dtmGroundNote` or the Scotland Canmore path disappear. A failing check means this tree would not rebuild the viewer that is deployed. Do not upload that build.

One filename difference: the recipe names the config `assets/config.93c04c53.js` (SHA-256 prefix). The live `index.html` references `assets/config.198ea3a0.js`, the MD5 prefix of the same bytes. Upload helpers were not in the recovery, so the rename step is not in this repo. The config bytes match. (Superseded 9 Nov 2026: production now serves the built page and `config.93c04c53.js`; see "What is live" below.)

Recovered Worker and relay sources matched `gb/worker` and `gb/relay` already on main, so they were not copied again. Wrangler files from that recovery were not added: they are deploy configuration, `wrangler.jsonc` is gitignored, and this sync does not deploy. Wiltshire (`configs/wiltshire.js`, `https://lidar-lens-public.tim-daw.workers.dev/`) is unchanged. The "Look here up" Google link in `site/tools.js` is unchanged.

## 3D view (added 8 Nov 2026)

`site/view3d.js` lifts the ground in the lens out as a block that can be turned, lit and saved (GLB, STL). It is built as a separate deferred script (`assets/view3d.<hash>.js`) and loads three.js (`site/vendor/three3d.js`, rebuilt with `npm run build:three3d`) only when the view opens. It stays out of the main bundle, so `app.2cac7a32.js`, `app.6c9e6941.css` and `compat.912d81c4.js` are unchanged and `npm run check:gb-viewer` still passes; the only page change is one extra script line.

`node scripts/build_site.mjs gb/config-live-test.js` at `90a4789` writes `assets/three3d.b0d9954d.js` and `assets/view3d.594e1593.js`. Those two, then `index.html` last, are what the live-test Worker serves. The built test `index.html` matches the previous test page except the view3d script name, because that page already uses `assets/config.a02cae18.js` (the SHA-256 prefix of `gb/config-live-test.js`).

Production was not the same until 9 Nov 2026 (see "What is live" below). Its page must keep `assets/config.198ea3a0.js`, the MD5 prefix of `gb/config.js`. A rebuild with `gb/config.js` names those same config bytes `assets/config.93c04c53.js`. Do not replace the production page with that built file. Upload the two scripts above, then upload last a copy of the existing production `index.html` whose only addition is `<script defer src="assets/view3d.594e1593.js"></script>` after `app.2cac7a32.js`. Leave the app, CSS, compat, `config.198ea3a0.js` and `live-sw.js` as they are. The new three.js file is required: `view3d` uses `PCFSoftShadowMap`, which `three3d.7b406472.js` does not export.

Sun: the 3D sun sliders start from the lens's sun. With the single-sun hillshade they also move the lens's sun and the draped image relights; with a lit surface the sun lights the block and casts shadows (on by default on desktops, off on phones). Browser checks: `node tests/view3d.test.mjs <site URL>` (opening three times in a row, sun start and relighting, a watertight block, the no-WebGL 2 message).

## Combined VAT view (added 9 Nov 2026)

Visualisation option 10, "Combined VAT" (key V, phone mode bar "V"). It is Kokalj and Somrak's (2019) combined visualisation for archaeological topography, written in the lens's own GLSL from the paper's recipe and RVT's published blend settings (`settings/blender_VAT.json`, `default_terrains_settings.json`). No RVT code is copied.

- Each VAT, rendered bottom up as RVT's blender does: hillshade (sun 315°) normal 100%, then slope (inverted, 0–max°) luminosity 50%, then positive openness (min–max°) overlay 50%, then sky-view factor (min–1) multiply 25%.
- General terrain: sun elevation 35°, slope 0–50°, openness 68–93°, SVF 0.7–1, horizon radius 10 m. Flat terrain: 15°, 0–15°, 85–93°, 0.9–1, 20 m.
- Combined VAT = general at 50% opacity over flat.
- One horizon search out to 20 m. Samples within 10 m also give the general-terrain SVF and openness, so the cost is about one sky-view pass, roughly 1.1× in software GL.
- True heights (no vertical exaggeration; the slider is disabled). Fixed 0–1 display scale as in RVT. The Contrast slider narrows it about the middle. The Auto contrast (2–98%) tick is Combined VAT's own option and is off by default (`va=1` in share links). When it is on, the lens's percentile stretch is used instead of the fixed scale. A one-line legend under the menu says what light and dark mean, and the menu option's tooltip gives the credit.
- Starting look (Tim, 9 Nov): Contrast 1.15× and Gamma 1.15 (`MODE_LOOK` in `site/lens.js`), slightly punchier and darker in the mid-tones than plain RVT. They are set when Combined VAT is chosen while the sliders are still at the previous mode's starting values. Values the user has changed are kept. Leaving Combined VAT goes back to 1 and 1 in the same way. (Release 6, 11 Nov 2026: softened to Contrast 1.1× and Gamma 1; see "Default looks and per-view settings" below.)
- Differences from RVT: the lens's sparse horizon sampling (16 directions × 14 steps on desktop, 8 × 6 on phones; RVT reads every pixel along each ray). No SVF noise removal (RVT's flat setting uses noise level 3). Radii are in metres, so at zooms below 17 they span fewer, coarser pixels.
- Computed in the browser from the DTM tiles already fetched and cached. No new Worker route, no new R2 objects, no extra cache use. The mosaic carries neighbouring tiles plus a margin (at least 96 screen px, against a 20 m ≈ 27 px horizon at z17), so tile edges show no seams.

## Openness difference (mode 11, added 9 Nov 2026)

Visualisation 11, "Openness difference" (key O). (positive openness − negative openness) / 2, in degrees: openness after Yokoyama, Shirasawa and Pike (2002), the difference after Chiba, Kaneta and Suzuki (2008), the ridge–valley index of red relief image maps. Written from the papers; no code is ported.

- One horizon search: the loop that modes 8 and 9 use already tracks the highest (`mx`) and lowest (`mn`) angle in each direction, so mode 11 adds `−(mx + mn)/2` per direction instead of running two searches. Same radius slider, 16 directions × 14 steps, 8 × 6 on phones (the menu tooltip says so). The vertical exaggeration applies, as in modes 8 and 9.
- Display: centred on zero with symmetric auto-contrast (2–98%), grey by default (ridges light, hollows dark). The colour ramps work; "Red relief colours (slope in red)" is offered in the ramp list for this mode only and uses the mode 6 colour rule.
- Margin: `needPx()` in `wantMosaic` (live mode) widens the lens margin to the horizon radius when it would pass the usual 96 px (radius capped at 120 data px, 64 on phones). Other modes are unchanged.
- CPU fallback: same method in `makeCPU`.
- Checks: `node tests/modes.test.mjs <site URL> 11` (renders at Stonehenge, Pentre Ifan and Clava, differs from hillshade, share-link round trip, phone size, CPU fallback, timings, no errors). Test site: Clava, NH 757 445, cairn rims light and inner hollows dark.
- `npm run check:gb-viewer` pins the new `app.73ba7c7a.js`: this is an intended release (live-test now, production once Tim approves), so the hashes changed in the same commit.

## Local dominance (mode 12; live from 10 Nov 2026)

Visualisation 12, "Local dominance" (key L), after Hesse (2016). An observer stands `h` m above each point; the value is the mean angle (degrees) down to every sample on rings from the inner to the outer radius, 1 m apart (one data pixel apart when pixels are larger than 1 m), in 24 directions (12 on phones; the tooltip says so). True heights: the vertical exaggeration slider is disabled for this mode, as for Combined VAT. Settings under the menu, saved in share links (`ld0`, `ld1`, `ldh`): inner radius 10 m (2–30), outer 20 m (5–60), observer 1.7 m (0.5–5); RVT's defaults, converted from pixels on 1 m data to metres. Grey, auto-contrast 2–98%. `needPx` widens the live margin to the outer radius. CPU fallback: same method.

Test: open the viewer at Normanton Down (SU 115 413), mode 12. Each barrow, including the low ploughed ones, should be a bright spot. Automated: `node tests/modes.test.mjs <url> 12`.

## Presets trial (live-test only, 15 Nov 2026; branch `grok/presets-trial`, not on production or Wiltshire)

Ported from `grok/presets-prefetch` (12c1d0c, brief `briefs/2026-11-04-presets-checks-prefetch.md`) onto main `ac6eca6`. Built with `node scripts/build_site.mjs gb/config-live-test.js`; only `index.html` and the app JS/CSS differ from main's live-test build.
- Presets: four buttons at the top of Visualisation (Overview = multi-direction hillshade, the new default; Earthworks = red relief; Low sun = hillshade at 20°, VE 3; Banks and hollows = local relief, radius 20 m). The mode list, ramps, contrast, gamma, opacity, lens size and full screen fold into a closed Advanced section; the sun dial and elevation stay visible. Contrast is the view's own default look (MODE_LOOK) times the brief's factor, so the release 6 per-view looks are kept. Any hand change clears the highlight; Reset to defaults returns to Overview; share links add `p=<preset>`. Phones: the number strip becomes the four presets plus VAT.
- What's here?: a "Light from the other side" button (sun +180°, again to undo; views without a sun switch to hillshade and back) and three check questions, above the folded measurements. The footer is one short line; the full note is in About / data.
- Idle prefetch (item 4 of the brief): dropped by Tim on 15 Nov 2026 after a first live-test deploy. Most GB tiles now come from the Worker's tile cache (`tc/`), so prefetched relay blocks (about 0.5 MB per stop) were rarely used. `site/live-sw.js` is the same as main, so Wiltshire and the GB workers are unaffected.
- `npm run check:gb-viewer` fails on this branch by design: it pins the production build, which this trial does not change.
- Rollback: `/workspace/lidar-cvat/rollback-20261115-presets-livetest/` (on the box).

## Combined VAT as the opening view (live-test trial, 10 Dec 2026, Tim pt3058u; branch `grok/vat-default-livetest`, not on production, Wiltshire or any other lens)

Tim: "VAT is the best impact for an opening view." A new first preset, `vat` ("Combined VAT", phone label "VAT": mode 10, sun 315/35, grey), is now the default (`P0` in `site/lens.js`), so a visit with no mode in the link opens in Combined VAT. Overview (multi-direction hillshade) stays as the second preset and in the mode list under Advanced. On phones the separate VAT button is dropped when a preset is already Combined VAT (`site/ui.js`), so the strip is still five buttons. Opening links that name a mode, and `Reset to defaults`, behave as before except that the default is now Combined VAT. Phones keep the lighter horizon search (8 directions x 6 steps). No config defines `presets`, so every lens built from `site/lens.js` (production GB, live-test, Wiltshire, Ure, England, Anglesey, example) takes the new default when it is next rebuilt; only live-test has been. Built with `node scripts/build_site.mjs gb/config-live-test.js`: only `index.html` and `assets/app.2e3348c8.js` differ from the previous live-test build (`app.68e75a32.js`); `live-sw.js`, config, CSS, compat, field, view3d and viewshed are unchanged. `npm run check:gb-viewer` fails on this branch by design (it pins production's `app.68e75a32.js`); at promotion the pin moves to the new production hash.

**Production (10 Dec 2026, Tim pt3060u "make it live"):** the Combined VAT opening view and the sixth Hillshade preset (commits 44ff1d7 and 7cfa6a8, branch `grok/vat-default-livetest`) are live on production (`gb/` in `lidar-lens-scotland`; lidarlens.sarsen.org and lidar-lens-gb.tim-daw.workers.dev). Uploaded `assets/app.67338248.js` and `assets/app.e3907368.css`, then `index.html` last (md5 52e72b56...). Before: `index.html` md5 15cf690b..., `app.68e75a32.js`, `app.25cc4b45.css`. Rollback: `/workspace/collingbourne-lidar/rollback-prod/` on the box (old `index.html` and assets, `ROLLBACK-prod.sh`, untested). `check:gb-viewer` pin moved to the new hashes. Wiltshire (`app.22a4f11c.js`) and the other lenses were not rebuilt.

## Sixth preset: Hillshade (live-test trial, 10 Dec 2026, Tim pt3059u; same branch `grok/vat-default-livetest`)

Tim asked for a sixth preset button under Visualisation to balance the grid: the single-sun hillshade, "the traditional view". A new last preset `hillshade` ("Hillshade", phone label "Hill-" / "shade" via a soft hyphen) is mode 0, sun 315°, 45° up, vertical exaggeration x1 (the standard hillshade settings), grey. Combined VAT stays the opening view. Desktop and phone panel: 3 rows of 2. Phone strip: six buttons fit at 360-430 px; the strip tightens its gaps and side padding only when it holds six buttons (`#modes:has(>button:nth-child(6))`), and phones under 375 px also drop to 10.5 px text, so five-button builds are unchanged. Files: `site/lens.js` (preset), `site/index.html` (two CSS rules).

## Field mode (trial on live-test 11 Nov 2026)

A Field / Lab switch (Lab is the full research view): in the panel header on desktop, floating at the top right on a phone, beside the search box in field mode. The choice is remembered on the device (localStorage `lidarlens.field.v1`) and carried in links: `ui=field`, or `ui=research` / `ui=lab` (`mode` is already the visualisation number). A link without `ui=` follows the device's last choice.

Field mode (`site/field.js`, a separate deferred asset `assets/field.<hash>.js`) hides the research panel and chrome and shows a bottom sheet built for cold fingers and gloves: every control at least 56 px, high contrast, one-handed at 360–420 px wide, also usable on desktop.

- Target: tap ◎ Target then the map, or search for a place or grid reference. It is remembered across reloads and carried in links as `tgt=lat,lng`.
- Done: a labelled ✓ Done button beside the readout clears the target. Within 25 m of it (or the GPS accuracy, up to 50 m) a full-width green "✓ Done: clear target" button is offered instead. Clearing collapses the readout so only the buttons remain, and stops the map re-framing: it stays where it is, with your GPS dot.
- Your position: GPS (`watchPosition`, high accuracy) as a blue dot with its accuracy circle, on the same map as the target (red ring).
- Readout: distance and bearing to the target in large text with an arrow, updated live. The map stays north-up. With a compass (`deviceorientationabsolute` on Android, `webkitCompassHeading` on iOS after a tap on "Use compass", which iOS needs for its permission prompt) the arrow turns with the phone so it points the way to go; without one, or if permission is refused, it points from north on the map and the readout says so. The numeric bearing is shown (true bearing; the compass is magnetic, about 1° different in southern England, deliberately not corrected). On narrow phones (≤390 px), or whenever distance, arrow and direction would not fit on one line, the degrees are dropped so the readout stays on one line.
- Framing: you and the target are kept in view together, clear of the search bar and sheet. If they are too far apart to show both above zoom 12, it centres on you at zoom 15. Panning stops following; Recentre resumes it.
- Views: Hillshade (mode 0, LiDAR full screen), VAT (Combined VAT, mode 10, full screen), Old map (LiDAR put away, the first old map over the aerial) and, from release 6, Aerial (LiDAR put away and no old map, so the aerial photo shows for finding your way). The four view buttons share one row and are at least 48 px high.
- What is it?: the What's here card for the target, or for your position if there is no target.
- GPS blocked, unavailable or no fix: a one-line note ("Location blocked") with Retry and ✕ to hide it; the full advice is its tooltip. The map and target still work.
- Framing centres the target (or you and the target) in the part of the map you can see: below the search bar, above the sheet (beside it on desktop) and clear of the zoom buttons. It re-centres when the sheet changes height. The sheet is kept compact on phones (about a third of a 360×760 screen with the note).
- Zoom: big (56 px) + and − buttons at the right, under the search bar, in field mode on every device.
- Lens: the LiDAR is full screen in field mode; the lens centre (`l=`) is kept on the target, or the centre of the visible map with no target, and recomputed on move and resize, so it is right when you go back to Lab.
- Old map shows the old map and puts the LiDAR away without changing full screen or the visualisation; Hillshade or VAT brings the full-screen LiDAR straight back.
- The compass offer ("Use compass") appears only on a phone or tablet with a GPS fix and a target; only that button asks for permission.
- Home screen: the main manifest (`site.webmanifest`, start_url unchanged) has a "LiDAR Field" / "Field" shortcut to `./?ui=field` with a field icon (96 and 192 px). In field mode the page points at `field.webmanifest` (LiDAR Field app, start_url and id `./?ui=field`), uses a field apple-touch-icon and title, and keeps `?ui=field` in the address, so Add to Home screen opens field mode on Android (manifest) and iOS (which uses the address). Lab mode puts the main manifest, icon and address back. A query is used because a #hash may be dropped.
- Leaving field mode restores the research visualisation, full-screen setting, old map and background that were in use.

Tests: `tests/field.test.mjs` (desktop, 360 and 420 px phones with simulated GPS, GPS denied) and `tests/layout-flip.test.mjs`.

## Phone or desktop layout at load (fixed 11 Nov 2026)

The CSS layout follows the viewport live, but the panel (hidden on phones), the open sections and the lens position were set once by JS at load. A page that started while the viewport was wide or not yet final (Chrome prerender, a restored or background tab, rotation, folding screens) kept the desktop state under phone CSS, so a phone sometimes opened with the panel and every section open and the lens off-centre. `ui.js` now re-applies that state whenever the phone or sheet media query changes.

## Clicked-spot ring (changed 11 Nov 2026)

A click on the map (no tool on) pins the position readout there and draws a small red ring. It used to stay until Esc. It is now released, ring and all, as soon as the map is dragged or zoomed, or when the What's here card it marks is closed. A What's here click draws no red ring at all: its yellow ring marks the spot while the card is open; in field mode a tap does not pin at all (the field target ring is separate and stays until Done). Sharing a point is unaffected: `l=` is the lens position, not this ring. `tests/pin.test.mjs`.

## What is live (15 Nov 2026, after the seabed release)

Seabed release, 15 Nov 2026 (Tim pt2243u, "Looks good, make it live", and after the Isle of Man fix "Yes, make it live once the uploads finish"): production now serves `app.9fd53d20.js`, `viewshed.efcec107.js`, `config.1fb6b29b.js` (SHA-256 `1fb6b29b…`, `gb/config.js` with the `seabed` block) and `live-sw.js` SHA-256 `11ae76c9…` (built with `gb/seabed-route.js`; `8fa25ed0…` until the coastline-mask fix later on 15 Nov 2026); `index.html`, `config.js` at the root change with them. The other production files listed below are unchanged. Seabed tiles under `gb/seabed/` (3,910 incl. index), `gb/seabed/mb/` (5,475 incl. index) and the coastline mask `gb/coastmask2/` (1,693 incl. index), each checked byte-for-byte against the build. Rollback: `/workspace/lidar-cvat/rollback-20261115-seabed-prod/` (on the box; `ROLLBACK-prod.txt` restores `index.html`, `config.js`, `live-sw.js`). Coastline-mask fix (15 Nov 2026 ~15:50, Tim "Looks right, carry on"): 86 mask tiles and the mask index under `gb/coastmask2/` (now 1,716 files incl. index) and `live-sw.js` replaced; rollback `/workspace/lidar-cvat/rollback-20261115-maskfix-prod/`. Where the list below names `app.cba371ab.js`, `viewshed.ff09a358.js`, `config.abc55743.js` for production, read the seabed files above (the old ones stay in R2 for cached pages).

**Wiltshire was not rebuilt from this tree after 14 Nov 2026.** Catch-up (16 Dec 2026, Tim approved Combined VAT as the opening view and the six presets): rebuild `configs/wiltshire.js` from current main and deploy as in [worker/wiltshire/DEPLOY.md](../worker/wiltshire/DEPLOY.md). Do not deploy from a pull request. The seabed changes in the shared `site/lens.js`, `site/tools.js` and `site/viewshed.js` are gated on `LC.seabed` / `LC.fallback` (Wiltshire's config has neither, so it would behave the same), but they change the bytes: `node scripts/build_site.mjs configs/wiltshire.js` now writes `app.bd32995e.js` and `viewshed.efcec107.js`, while the deployed Wiltshire site (left untouched, Tim's decision 15 Nov 2026) still serves `app.22a4f11c.js` and `viewshed.ff09a358.js` from main `4d501cc`. Every other Wiltshire file still matches the build. Rebuild and redeploy Wiltshire only on a deliberate release.

Every live viewer is an exact build of this tree, with no hand-edited pages (full-file comparison of every built file, manifests and icons included, against all four hosts, 11 Nov 2026; production, live-test and Wiltshire again 13 and 14 Nov 2026):

- Production (`gb/` in `lidar-lens-scotland`, served at lidarlens.sarsen.org and lidar-lens-gb.tim-daw.workers.dev): `node scripts/build_site.mjs gb/config.js`. `index.html`, `live-sw.js`, `config.js`, `site.webmanifest`, `field.webmanifest`, the `field-*.png` icons, `towns.json`, `app.cba371ab.js`, `field.dfa3da3a.js`, `app.a852a2b4.css`, `compat.912d81c4.js`, `config.abc55743.js`, `view3d.c395565d.js`, `viewshed.ff09a358.js`, `sky3d.ed2ba8c8.js` and `three3d.8937def9.js` are byte-identical to the build, with the GEM-15 tiles, the territorial-sea mask (`gem15/mask-v1.json`) and the RAF Fylingdales GEM-15 tiles under `gb/gem15/`, the England/Wales zoom 8-10 overview under `gb/ewov/` and the zoom 6-7 all-GB overview under `gb/gbov/` (hillshade smoothing release, 14 Nov 2026, t2198u; before it `app.d0ff1675.js` (field-logic release, 13 Nov 2026); before that `app.e8f10448.js`, `field.013a0eee.js` (zoom-out and territorial-sea release, 13 Nov 2026, t2183u); before it `app.173dce26.js`, `config.1b3453eb.js`; before the GEM-15 release `app.1d944f95.js`, `config.93c04c53.js`, `viewshed.4085e50a.js`; before release 7 `field.430ac1f2.js`; before release 6 `app.f072dc8d.js`, `field.d0d1173d.js`, `app.6c9e6941.css`, `viewshed.192616a0.js`; before the field mode release `app.4131826f.js`, `view3d.457bfd53.js` and no field files; before the inside-the-dome release `view3d.71560778.js`, `viewshed.bbbdb346.js`, `sky3d.5ab5d8b8.js`; before the View from here / sky dome release `app.8f528015.js`, `view3d.e10e92f9.js`, `three3d.1b72ca05.js`; before the MSTP / water release `app.8c00751d.js` and `view3d.6b3214ac.js`). The page asks for `config.93c04c53.js`; the old `config.198ea3a0.js` (same bytes) stays in R2 for old cached pages. `live-sw.js` (SHA-256 `245df327…`, GEM-15 gap fill, 14 Nov 2026, t2205u; before it `db4aebba…` (hillshade smoothing release); before that `f4d1c89a…`) is built by `gb/make_sw.mjs` with `gb/gem15-route.js`.
- Live-test (`gb-live-test/`): `node scripts/build_site.mjs gb/config-live-test.js`. Byte-identical to main.
- Wiltshire (`public/` in `lidar-lens-wiltshire`, Worker `lidar-lens-public`): `node scripts/build_site.mjs configs/wiltshire.js` (`app.22a4f11c.js`, `field.dfa3da3a.js`, `app.a852a2b4.css`, `viewshed.ff09a358.js`, `view3d.c395565d.js`, the same field manifest and icons; no GEM-15 (its config has no `fallback`, so its `live-sw.js` is unchanged; no `townSearch`, so no town list); before the hillshade smoothing release `app.b1953361.js`; before the field-logic release `app.0cf39d12.js`, `field.013a0eee.js`; before the zoom-out release `app.6d30b244.js`; before the GEM-15 release `app.ad94b4e6.js`, `viewshed.4085e50a.js`; before release 7 `field.430ac1f2.js`; before release 6 `app.7e6839d5.js`, `field.d0d1173d.js`, `app.6c9e6941.css`, `viewshed.192616a0.js`; before the field mode release `app.09530eb1.js`, `view3d.457bfd53.js`; `sky3d.ed2ba8c8.js`, `three3d.8937def9.js`, `config.11b9b8f9.js`; before the inside-the-dome release `view3d.71560778.js`, `viewshed.bbbdb346.js`, `sky3d.5ab5d8b8.js`; before View from here / sky dome `app.94460541.js`, before MSTP / water `app.34e16d74.js`, before local dominance/MSRM `app.804283e0.js`, before mode 11 `app.468b2020.js`). It once ran a hand-patched bundle (`app.0de74083.js`) that this tree could not rebuild.

- Sky dome: it opens with the camera inside the dome (sky panel button "Inside the dome", on by default; click it for the outside view over the block). Share links add `dome=out` for the outside view; older `dome=in` links still open inside. Checks: `node tests/inside.test.mjs <site URL> [dist]`.
- Field mode (live on production and Wiltshire from 11 Nov 2026): the Field / Lab switch, `#ui=field` or `?ui=field` links, and the "LiDAR Field" home-screen shortcut (`site.webmanifest` shortcut, `field.webmanifest`, all relative so each host's shortcut opens itself). Same release: the phone-layout fix, the clicked-spot red ring that no longer lingers, and the Oscar Wilde line on the sky dome loading message. On Wiltshire, field mode hides the 3D-model boxes so a tap sets the target. Checks: `node tests/field.test.mjs`, `field2.test.mjs`, `pin.test.mjs`, `layout-flip.test.mjs`, `sky-quote.test.mjs` `<site URL> [dist]`.
- Hillshade smoothing release (live on production and Wiltshire from 14 Nov 2026, Tim t2198u; trialled on live-test 13 Nov 2026, t2197u, after Bert Temme's post on blocky hillshade fixed by bilinear interpolation): (1) `site/lens.js` passes the final shader's top-left offset as `tl-org*sc`, worked out in JS doubles. World pixel coordinates at zoom 17-20 (up to about 2.7e8) lost 1-16 px in a float32 uniform, so the bilinear magnification never interpolated: hard 8 x 8 px cells at zoom 20, 4 x 4 at zoom 19, and a 2 x 2 blur at zoom 17 (worse east of Greenwich). (2) `gb/gem15-route.js` enlarges zoom 13 GEM-15 to zoom 14-17 with Catmull-Rom bicubic instead of bilinear (no 11 m crease grid in the hillshade; heights move at most ~0.36 m; finished-tile cache `gem15-out-v3`, older `gem15-out-*` caches dropped on activate). Wiltshire takes only the lens.js fix (its `live-sw.js` is unchanged). Rollback: `/workspace/lidar-cvat/rollback-20261114-hillshade-prod/` (on the box): byte copies of production and Wiltshire as served before, with upload payloads for `index.html` (+ production `live-sw.js`); old assets stay in R2.
- GEM-15 release (live on production from 13 Nov 2026, Tim pt2177u): the GEM-15 fallback in the LiDAR gaps exactly as trialled on live-test (see "GEM-15 fallback in the gaps" below): sepia in the lens, GEM-15 height estimates, island records, coverage notes and island search. Tiles copied to `gb/gem15/` (production no longer reads `gb-live-test/` paths). Wiltshire takes only the shared code (inert without `fallback`, plus the search fixes). Rollback: `/workspace/lidar-cvat/rollback-20261113-gem15/` (on the box): full byte copies of production, Wiltshire and live-test as served before; old assets stay in R2, so re-uploading the old `index.html`, `config.js` and `live-sw.js` is a full rollback (the tiles can stay).
- Release 7 (live on production and Wiltshire from 11 Nov 2026, Tim pt2125u): larger field controls on wide phones and the centring fixes in the "Release 7" section below; only `field.js` changed. Rollback: `/workspace/lidar-cvat/rollback-20261111-release7/` (on the box), the release-6 `index.html` and `site.webmanifest` for production and Wiltshire with upload payloads. Checks on production: `node tests/field-centre.test.mjs <site URL>` and the suites listed here.
- Release 6 (live on production and Wiltshire from 11 Nov 2026, Tim pt2117u): everything in the "Release 6" section above, including field go-to-target. Rollback: `/workspace/lidar-cvat/rollback-20261111-release6/` (on the box), the release-5 `index.html` and `site.webmanifest` for production and Wiltshire with upload payloads.
- Rollback for release 5: `/workspace/lidar-cvat/rollback-20261111-release5/` (on the box) holds the previous production, Wiltshire and live-test `index.html` and `site.webmanifest`, with upload payloads. Old assets were left in R2, so re-uploading those two files is a full rollback. Earlier releases: `rollback-20261110-release4/`, `rollback-20261110-release3/`, `rollback-20261110-release2/`.
- Sky dome rollback (10 Nov 2026): `rollback-20261110-release4/`.
- Root files: the build also writes `live-sw.js` and `nhle_places.json`, so every file the hosts serve comes from this tree (checked by a full-file comparison on 10 Nov 2026; `_headers` is not served). For a config in `gb/`, `scripts/build_site.mjs` builds `live-sw.js` with `gb/make_sw.mjs`. That script replaces the hand-run `gb/make_sw.py`, which read files outside this repository. It takes `site/live-sw.js`, `gb/worker/src/scot-core.mjs` (minus its export line), `gb/scot-shell.js`, `gb/gb-route.js` and the Scotland outline from the config. The live-test config gets the test relay and header. `nhle_places.json` is `gb/places.json` (1.96 MB: `configs/england-places.json` followed by 8,076 Historic Environment Scotland names). No script for the Scotland part was found, so the file is committed as served. Wiltshire keeps `site/live-sw.js` and `site/nhle_places.json`. `tests/gb-viewer-sync.mjs` pins both GB files.

Worker sources, checked against the source maps in the deployed scripts on 9 Nov 2026:

- `lidar-lens-gb` = `gb/worker/src/` (`index.js`, `ew-core.mjs`, `scot-core.mjs`).
- `lidar-lens-gb-live-test` = `gb/worker/src/index.live-test.js` (deploy it as `index.js` next to the same two `.mjs` files). It differs from `index.js` only in "GB TEST" comments and two User-Agent strings.
- `lidar-lens-public` (Wiltshire) = `worker/wiltshire/src/index.js`. That is an older form of `worker/src/index.js`: it has no Geograph route, fewer CSP hosts and User-Agent `lidar-lens-public`. Its vars are `PUBLIC_INDEX=1`, `HER_API=1`, `HER_BBOX=360000,110000,450000,200000`, `SITE_PREFIX=public/` and the `SHARED` terrain/rec/ctx regex, with the `RATE_LIMITER` (1200/60 s) and `HER_LIMITER` (30/60 s) bindings. As before, wrangler files are not committed.

Local dominance (12), MSRM (13), red–cyan 3D and 3D soft shading were promoted to production and Wiltshire on the morning of 10 Nov 2026 (before that: `app.73ba7c7a.js` / `app.804283e0.js`, main `0a224a5`). Mode 11 was promoted at about 22:20 GMT on 9 Nov 2026 (before that: `app.836b5ebc.js` / `app.468b2020.js`, main `5058fe4`).

Rollback: the previous production, Wiltshire and live-test pages, with upload payloads, are on the box under `/workspace/lidar-cvat/rollback-20261110-release/` (this release), `/workspace/lidar-cvat/rollback-20261109-mode11-promotion/` (mode 11) and `/workspace/lidar-cvat/rollback-20261109-promotion/` (Combined VAT). The old app files are still in R2, so restoring an `index.html` is enough.

### Multi-scale relief model (mode 13; live from 10 Nov 2026)

After Orengo & Petrie (2018), ESPL 43, 1361–1369. Because the printed sum of successive differences cancels term by term, the result is (LP(i^x) − LP(n^x)) / (n − i), using two box (mean) filters. i and n are taken from the paper with rr = metres per pixel, and fmin is raised to rr as RVT does. Parameters: smallest feature mf0 (default 0 m), largest feature mf1 (default 20 m) and scaling mx (default 2). There is an option to draw it at 70% over the multi-direction hillshade (msh). The display uses a ±2.5 σ standard-deviation stretch. On phones the larger filter is capped at 64 px (120 px on desktop). Key M.

**Test method.** Stonehenge Cursus (51.18698, −1.81537, z16) and Normanton Down (z17). Compare with LRM (mode 3): the Cursus banks and ditches and the barrows should read clearly at 0–20 m, without LRM's broad halos. Changing the largest feature to 60 m should bring in broader relief. Automated: `node tests/modes.test.mjs <url> 13`. Renders are in /workspace/lidar-cvat/msrm/.

## Release 6 (live-test 11 Nov 2026; production and Wiltshire 11 Nov 2026)

- Field mode: fourth view button "Aerial"; the open search-results list sits over the big zoom buttons (`#titlebox` above them in field mode).
- Field / Lab switch: at least 12 px after "Controls" in the panel header whatever the font; the floating phone switch keeps 8 px clear of the Controls button (to its left when that is a tall side button), and moves into the panel header when an open side panel would sit under it.
- View from here / sky dome: every height tile has a deadline (`TILE_MS` 20 s, `TRY_MS` 9 s per request, in `site/viewshed.js`). A tile that never answers is given up and counts as no data, like the sea or a missing tile, so the build always finishes; the warning line says how many tiles were late. The 10 km far ground is unchanged. Check: `node tests/vfh-timeout.test.mjs <site URL> [dist]` (makes far tiles hang at Boscastle).
- Default looks and per-view settings: defaults were measured at Stonehenge, Avebury, Savernake and Boscastle (mean brightness and the share of the screen clipped to black or white; `/workspace/lidar-cvat/release6-defaults/` on the box) and softened where a view opened too dark or clipped heavily (`MODE_LOOK` in `site/lens.js`). Contrast, Gamma, colour ramp and auto contrast are now kept per view for the visit: a view opens at its own default the first time and at the user's own setting when they come back, so a tweak no longer carries into the next view. "Default look for this view" (under Gamma) resets the current view only; "Reset to defaults" resets all. Sun, vertical exaggeration, radius, opacity and lens size stay shared. Share links carry the look of the view they open in and render as before. Checks: `node tests/lab-views.test.mjs`, `node tests/field3.test.mjs <site URL> [dist]`.
- Field mode, going to the target and back (Tim, 11 Nov): with a target set, the distance and bearing readout is a button (thin outline and a › chevron, at least 48 px tall). Tapping it, or Enter when it has focus, shows the target, however far away, centred in the part of the map you can see (clear of the search bar, the sheet and the zoom buttons) at zoom 16 or closer, and stops following. GPS updates then leave the map alone until Recentre is tapped, which comes back to you (with the target too when it is near) and follows again. No new buttons. A readout that would still wrap without the degrees (e.g. "589 km N" at 360 px) drops a size. Check: `node tests/field4.test.mjs <site URL> [dist]` (Perth from Stonehenge and a target 260 m away, at 360x760, 375x812 and 1280x800).

## Release 7 (live-test 11 Nov 2026; production and Wiltshire 11 Nov 2026)

Tim on an Android phone (pt2121u): the field controls looked small, and the centring was sometimes out. Only `site/field.js` changes.

- Sizes on wide phones: an Android phone with a smaller "display size" is 440 to 480 CSS px wide, so each CSS px is physically smaller than on a 360 to 412 px phone, and the field controls, all fixed px sizes tuned at 375 px, looked small. From 441 to 700 px wide, field-mode text now grows with the width up to 1.2× at 480 px (`--fs`) and button heights up to 1.1× (`--hs`), so the sheet stays compact (about a third of the screen). 440 px and narrower are unchanged. The page's viewport meta (`width=device-width, initial-scale=1`) was right and Chrome's text autosizing does not apply.
- Centring: the middle of the visible map is now the middle of the screen across (before, the zoom buttons' margin pushed it about 38 px left) and halfway between the search bar and the sheet down; an open list of search results does not count. When you and the target are too far apart to show both, you are centred there (before, `setView` put you in the middle of the whole screen, under the top of the sheet, about 100 px low). Near: both are framed with their midpoint in the middle. GPS updates while following keep that in the middle at the same zoom. Go to target keeps the target there through the + and − buttons (which now zoom about the middle of the visible map, not the middle of the screen), the sheet changing height (fonts, notes), the URL bar or a rotation, until the map is dragged or pinched. Check: `node tests/field-centre.test.mjs <site URL> [dist]` (measures the drawn ring and dot against the middle of the visible map at 360, 375, 412, 460 and 480 px wide, DPR 2.6 to 3.5; 6 px tolerance).

### View from here and the sky dome (trial, branch `feature/view-from-here`, not deployed)

**View from here** (`site/viewshed.js`, key E, a separate deferred script like `view3d.js`; the main bundle is unchanged). Click a spot. The tool fetches the lens's own height tiles in four rings (zoom 17 to 200 m, 15 to 1 km, 14 to 3 km, 13 to 10 km: about 110 tiles, 30 or so LiDAR blocks), then sweeps 1,440 bearings from 1.5 m above the ground. The angle to a point at distance d and height h is atan((h − eye − d²(1 − k)/2R)/d), with R = 6,371 km and k = 0.13; a point is in view if nothing nearer on its bearing stands higher in angle. Ground in view is tinted (or hidden ground shaded), the skyline is drawn on the map, and a chart gives its height round the compass. Bearings whose skyline lies in the last tenth of the range, or where the LiDAR stops short, are amber: higher ground beyond 10 km is not in the model, and the readout gives the height it would need to show. Share links carry `vp=lat,lng`. The swept skyline is on `window.__viewshed.state()`.

**Sky** (tick box in the 3D view; `scripts/sky3d/` built into `site/vendor/sky3d.js` by `npm run build:sky3d`, fetched only when ticked). A dome centred on the eye at the viewpoint (the View from here spot if it is in the lens, otherwise the lens centre): the swept skyline as its rim, the Sun and Moon at true size, about 1,600 stars, the Sun's solstice and equinox paths and the Moon's major and minor standstill limits for the year shown, and today's paths. Year (4500 BC to the present), day and time controls; Sunrise, Sunset, Moonrise and Moonset find the moment the chosen edge of the disc, as seen, meets the real skyline. "Stand at the viewpoint" puts the camera at the eye, heights at 1×.

**Sky calculations** (`scripts/sky3d/astro.js`). astronomy-engine 2.1.19 (MIT) gives the Sun's and Moon's positions. Its own places of date are not used for ancient years: its precession polynomials and truncated planetary series put the midsummer Sun of 2500 BC at declination 23.86°, where the obliquity was 23.97° (Laskar 1986), about 0.2° of bearing at sunrise at this latitude. `astro.js` takes the Sun's longitude of date with latitude zero, the Moon's longitude and latitude of date from the lunar theory, Laskar's obliquity, mean sidereal time (Meeus), parallax and Saemundsson refraction. For 2026 it agrees with astronomy-engine to 0.01° (Sun) and 0.02° (Moon). Stars have no proper motion. Ancient clock times are nominal.

**Tests.** `node tests/astro.test.mjs` (Node: the calculations, 19 checks); from `tests/`, `node viewshed.test.mjs <url> [dist]` (sweep against known answers, then Stonehenge: north-east skyline 0.58° at 2.7 km) and `node sky.test.mjs <url> [dist]` (dome, 2500 BC midsummer first gleam at 49.3° from the centre of Stonehenge, standing view, clean removal). With a `dist` folder the build is tested on the live site's tiles before deployment.

**Ways in (10 Nov 2026).** The sky dome has its own button at the top of Tools, "★ Sky: Sun, Moon and stars from a spot" (key K). With a viewpoint set it opens the 3D view with the dome; without one it asks "click a spot to stand at", works out the view from that spot and then opens the dome. In the 3D view a "★ Sky dome" button in the header turns the dome on and off (it ticks the Sky box; with no viewpoint in the block the dome stands at its centre). The older routes still work: View from here, then "3D view with sky", or the Sky tick box. While the dome is open the page link carries `sky=1`; a link with `sky=1` (and `vp=`, or none for the lens centre) opens straight into the dome. Checks: `node tests/sky-entry.test.mjs <url> [dist] [screenshot folder]`.

**Press-and-hold pop-up removed (10 Nov 2026).** Holding a point on the map (or right-clicking it) used to open a small pop-up with the grid reference and nearby Geograph photos. Tim found it annoying, so it is gone (`site/tools.js`). This changes the main bundle (`app.4131826f.js` on this branch; production stays on `app.8f528015.js`). What's here? (W), the tool you switch on, is unchanged. Checks: `node tests/hold.test.mjs <url> [dist]`.

**Star data.** `scripts/sky3d/bright_stars.json` is the 1,630 stars to V ≤ 5 from the Yale Bright Star Catalogue, 5th revised edition (Hoffleit & Warren 1991, CDS VizieR V/50). It is the magnitude-5 cut of the 2,887-star (V ≤ 5.5) list in stonehenge-block-3d `data/bright_stars.js`, and was checked row by row against VizieR V/50 on 10 Nov 2026 (positions within 0.001°, magnitudes equal). The About / data credit is added by `viewshed.js`.

**Limits.** Bare ground only; 10 km range; sea and gaps in the LiDAR are empty; the far skyline in Scotland is often outside the surveyed strips. The three.js subset (`three3d.js`) gained ten exports for the dome, so its hash and `view3d.js`'s change with this branch.

### Red–cyan 3D in the 3D view (live from 10 Nov 2026)

This adds a "Red–cyan 3D" tick box in the 3D view. It uses three.js AnaglyphEffect with Dubois (2001) colour matrices. `scripts/build_three3d.mjs` exposes its StereoCamera so the eye gap can be set to 1/30 of the viewing distance, with the eyes converging on the orbit target. The tick box is screen only: GLB and STL saves are unchanged. `site/vendor/three3d.js` has been rebuilt, which gives a new three3d hash.

**Test method.** Silbury Hill at z16 in hillshade, and Normanton Down at z17 in local dominance. Open 3D, tick the box and view with red–cyan glasses (red over the left eye). The mound and barrows should stand forward of the screen, and turning or zooming should stay comfortable. Automated: `node tests/view3d.test.mjs <url>` checks that colour fringes appear when ticked and go when unticked, with no errors. Renders are in /workspace/lidar-cvat/anaglyph/.

### Soft shading in the 3D view (live from 10 Nov 2026)

This is a tick box in the 3D view. It computes a sky-view factor per top vertex (Zakšek et al. 2011), using 16 directions within 10 m (8 on phones) at true heights. That is turned into a vertex-colour darkening of 0.55 + 0.45·clamp((SVF − 0.7)/0.3) on the lit and plain surfaces. The "Lens view, as shown" surface is left as drawn. It is computed once per block.
**Test method.** At Old Sarum (51.09345, −1.80575, z16), use the plain surface: ditches should darken and banks should stay light. Automated: `node tests/view3d.test.mjs <url>`.

### Multi-scale topographic position (mode 14, live from 10 Nov 2026)

After Lindsay, Cockburn & Russell (2015), Geomorphology 245, 51–61, with the colour composite of Guyot, Hubert-Moy & Lorho (2018), Remote Sensing 10, 225. DEV = (z − mean) / sd in square windows, computed from float64 summed-area tables on the CPU; that happens on both renderers, with the GL renderer reading the decoded heights back once per mosaic. Three scales follow RVT's defaults: local 1–5 m (blue), meso 5–50 m (green) and broad 50–500 m (red). Each colour is 1 − exp(−lightness·|DEVmax|), with lightness `mtl` defaulting to 1.2 as in RVT. Phones use three radii per scale. Areas over 250k px (90k on phones) are computed on every second pixel. Key T.
**Limitation:** windows are cut at the loaded area, which is 120 px beyond the view, or 64 on phones. That means the broad scale reaches the full 500 m only from about zoom 14 outwards, and the legend says so at closer zooms.

**Test method.** Silbury Hill (51.41543, −1.85759) at z14 and z16, compared with hillshade and LRM. The mound should read white or orange, standing out at all scales. Valleys and ridges should show as red bands, and banks and tracks in green and blue. Automated: `node tests/modes.test.mjs <url> 14`. Renders are in /workspace/lidar-cvat/mstp/.
**Colours (10 Nov 2026).** The ramp list for this mode adds "Three sizes in colour", which is the default and the RGB composite above. Choosing any other ramp (grey, viridis, magma and so on) shows a single value on that ramp. A new "On a colour ramp, show" choice sets which value: the strongest of the three sizes, i.e. max(local, meso, broad) of 1 − exp(−lightness·|DEVmax|) (the default), or one size on its own. The usual 2–98% auto contrast applies. The legend says what the ramp shows, and that it shows neither raised versus sunken ground nor, for "strongest", which size. The choice is saved in share links (`ramp`, `mts`). Checks: `node tests/mstp-palette.test.mjs <url>`, covering WebGL and the CPU fallback. Renders are in /workspace/lidar-cvat/mstp-palette/.

### Water level (live from 10 Nov 2026)

**2D map, full screen only.** Under "LiDAR full screen" there is a "Water level" tick box with a slider. Every LiDAR cell below the chosen level is shaded blue; deeper cells, over the first 3 m, get a darker blue. This happens in the final shader on WebGL, and in the draw loop on the CPU fallback. Moving the slider redraws without recomputing the visualisation. The slider spans the heights in view, sampled on a 56 × 56 grid (40 × 40 on phones). The readout gives the level in m OD, the share of the view under water and the range of ground heights. Share links carry `wat=1&wl=<m OD>`.
This is a level, not a flood model: any cell below the level fills, including hollows that are not connected to the river.

**3D view.** The water sheet from the 3D extras is kept. It starts at the map's level when water is on, is saved in GLB as "water level N m OD" only when shown, and is never in STL.

**Test method.** River Avon by Durrington (SU 1490 4250, 51.18154, −1.78821, z16), in full screen. Raise the level from about 72 to 82 m OD: the floodplain should fill first and the readout should rise. Automated: `node tests/water.test.mjs <url>` (desktop, phone and CPU fallback, share-link round trip, 3D start level) and `node tests/view3d.test.mjs <url>`. Renders are in /workspace/lidar-cvat/water-2d/.

## GEM-15 fallback in the gaps (live-test 13 Nov 2026; production 13 Nov 2026)

Where there is no open LiDAR (the gaps in Scotland, mainly Highland and Shetland; the Isle of Man; the Channel Islands) the live-test lens shows Google's GEM-15 (v1, experimental, CC BY 4.0; "This dataset is produced by Google"; Batchu et al. 2026, doi:10.31223/X55N75), bare-earth `dtm` band, 15 m, EGM96 heights. No Isle of Man, Jersey or Guernsey LiDAR is used (none is open). Production and Wiltshire are unchanged: the feature is switched on only by the `fallback` block in `gb/config-live-test.js`.

- Data: 37 one-degree DTM COGs from `gs://climate-and-sustainability/gem-15` (`gb/gem15/cells.txt`, 2.1 GB), no DSM. `gb/gem15/stage1.py` warps them (bilinear) to web-mercator z13 grids for tiles whose centre is in the Scotland outline or that touch the Isle of Man / Channel Islands boxes. `gb/gem15/stage2.py` keeps the z13 tiles with at least 64 GEM-15 land pixels not covered by the Scottish LiDAR overview (`/workspace/lidar-scotland/live/ov13`), or any on the islands (10,502 tiles), and builds z12-8 from all z13 grids (5,077). Terrarium lossless WebP, 1/16 m steps, blue channel = 2 mod 4 as the GEM-15 marker (LiDAR tiles are always 0 mod 4). 662 MB under `gb-live-test/gem15/` in `lidar-lens-scotland`, uploaded by `gb/gem15/upload_gem15.py` (index.json last). Not under `terrain/`, which production shares.
- Service worker: `gb/make_sw.mjs` appends `gb/gem15-route.js` and routes terrain requests through `GEM.route` when the config has `fallback`. LiDAR first: GEM-15 fills a tile only when the LiDAR path answers 404, or the empty pixels of a LiDAR tile with a hole of 1% or more; it never replaces a LiDAR pixel. On the Isle of Man and Channel Islands the LiDAR path is skipped. Zoom 14-17 are the z13 tile enlarged (bilinear), so nothing finer than 15 m is pretended. The page is told `{fb:'z/x/y'}`.
- Viewer (`site/lens.js`, `site/viewshed.js`, inert without `LC.fallback`): GEM-15 pixels are toned sepia in the lens (WebGL; not in the CPU fallback; amber hatching in v1 only), the lens ring turns amber and a note says "Not LiDAR here" while any lens tile holds GEM-15, the GEM-15 credit joins the map attribution, and About / data has a "Fallback terrain" paragraph. Heights: What's here?, the cursor readout, the profile, View from here, the 3D block and the water level treat GEM-15 pixels as no data, so no EGM96 height is ever shown as m OD.
- v2 (13 Nov 2026): no hatching; GEM-15 pixels are toned sepia in the lens (FIN shader). The page also reads the GEM-15 marker (blue = 2 mod 4) from each loaded tile, so the note and credit show when tiles come from a cache. What's here? and the cursor readout give a GEM-15 height only as an estimate, `≈ {h} m (GEM-15 estimate, ±{e} m, EGM96, not OD)`, with ±2 / ±4 / ±10+ m from the local slope (68% bands of the check against Scottish LiDAR: 600 z13 tiles, median bias −0.17 m, RMSE 3.8 m) and a warning next to steep ground or masked cells (Ben Nevis summit is ~165 m low). Profile, View from here, 3D and water level still ignore GEM-15.
- Islands (`fallback.regions` in `gb/config-live-test.js`): What's here? links each island's own heritage record (Isle of Man HER; Jersey HER and listed places; States of Guernsey protected lists; Sark and Alderney: none found) instead of English/Scottish ones. Coverage notes where they apply: the NLS six-inch map does not cover the Isle of Man (one-inch does) and no NLS old map covers the Channel Islands (panel note + on-map note when one is chosen); data layers: BGS only on the Isle of Man, none in the Channel Islands; no British grid refs in the Channel Islands (lat/long shown). Search: postcodes.io has no coordinates for IM/JE/GY postcodes, so those go to Nominatim (exact postcode only, often missing) with a plain message when not found; place names that only partly match monument names now also ask Nominatim (so 'Douglas' finds Douglas, Isle of Man).
- Live-test bounds now reach 48.85° N (Channel Islands) and the place search includes `im,je,gg`.
- Limits: GEM-15 masks water, snow/ice and some low-texture ground (no fill); no GEM-15 tiles exist for Foula or North Rona / Sula Sgeir. GEM-15 has its own processing-tile seams (straight steps in the hillshade, e.g. Glen Affric). Against the Scottish LiDAR overview the per-tile median GEM-15 minus LiDAR offset was -0.09 m (5-95%: -1.5 to +1.6 m, 201 tiles).
- Gap fill (live-test 14 Nov 2026, t2204u; production 14 Nov 2026, t2205u): stage 2 built a zoom 13 GEM-15 tile only where at least 64 of its pixels were GEM-15 land not covered by the Scottish LiDAR overview, so small coverage gaps (e.g. near Perth) stayed blank. `gb/make_gem15_gapfill.py` built 1,116 more zoom 13 tiles (any such pixel within 2 px of uncovered ground), copied to `gb/gem15/13/` and listed in `gb/gem15/index.json` (`added14nov`; 11,736 zoom 13 tiles). In `gb/gem15-route.js` a LiDAR hole under 1% is still filled when it reaches the tile edge, and 1-3 px no-data seams with LiDAR on both sides are bridged linearly from the LiDAR before any GEM-15 fill (finished-tile cache `gem15-out-v4`). Wiltshire has no GEM-15 and is unchanged. Rollback copies (previous production build and `gem15/index.json`): `/workspace/lidar-cvat/rollback-20261114-gemgap-prod/`; the added tiles are new keys, so the old index leaves them unused.

## Zero-height holes fix (live-test 15 Nov 2026; production 15 Nov 2026, Tim pt2259u; branch `grok/zero-height-fix`)

**Problem.** Pinholes (pixels with no LiDAR, showing the aerial photo) on low ground, e.g. Winterton, Norfolk
(52.72722, 1.62091). The EA DTM uses 0 for "no data" around its edges, so the code treated every 0 as no data
(`zeroIsNoData`). But real ground near sea level (Norfolk Broads, the Fens, Romney Marsh, the Severn levels) can read
exactly 0.00 m, more so after the relay's 1 cm rounding, so those single pixels were dropped.

**Fix.** A 0 is only "no data" when it lies in a 5 x 5 (or bigger) area made entirely of zeros: a 5 x 5 morphological
opening of the zero mask (`zeroArea()` in `site/live-sw.js` and `gb/worker/src/ew-core.mjs`). The EA edge fill and the
sea are large zero areas, so they stay as no data; lone or small clusters of real 0.00 m ground are kept.
Checked on the EA 1 m DTM at Winterton: 5,584 zeros after cm rounding, all kept; synthetic 1 x 1 and 3 x 3 zero
spots kept, a large zero area removed.

**Caches.** Old tiles have the holes baked in, so:
- Worker (live-test only, `index.live-test.js`): England and Wales stored tiles now go to `gb-live-test/tc/w2/`
  (new keys only; production's Worker also uses `gb-live-test/tc/w1/`, which is left untouched);
  Scotland stays in `tc/w1/` (unchanged code path). Production's Worker (`index.js`) does the same since the production
  release, so both Workers share `gb-live-test/tc/w2/`. The 100 GB `TC_MAX_BYTES` count (cron `tcCount`, stats in
  `gb-live-test/tc/_w1stats.json`) now lists `tc/w1/` and `tc/w2/` together (prefix `gb-live-test/tc/w`; `byCountry` keys
  such as `w1/sco`, `w2/eng`) but caps only the tiles still read (`w1/sco` and `w2/*`). The old `w1/eng` and `w1/wal`
  tiles (about 65 GB of the 73 GB counted on 15 Nov 2026) are no longer read; they are kept (shown as `notReadBytes`)
  until Tim decides to delete them. A count run started under the old w1-only prefix restarts.
- Browser: England/Wales `tc/` requests carry `?e=2` (a new URL, because the old ones are cached for a year as
  immutable; the Worker ignores the query), their Cache Storage key gets an `e2/` part, the GB `VER` goes to `v8`
  and the seabed output cache to `seabed-out-v7`.

**Live-test build.** Live-test runs this branch merged with `grok/presets-trial` (presets and "Light from the
other side"), built locally as `node scripts/build_site.mjs gb/config-live-test.js`; the two branches do not touch
the same files.

**Production (15 Nov 2026, Tim "Ok, make it live", pt2259u).** Built from this branch alone (no presets):
`node scripts/build_site.mjs gb/config.js` changes only `live-sw.js` (SHA-256 `2ef1d262…`, VER v8; before it `11ae76c9…`);
`index.html` and every asset stay byte-identical (`app.9fd53d20.js`, `app.a852a2b4.css`, `config.1fb6b29b.js`), so
`check:gb-viewer` only needed the new `live-sw.js` pin. Production Worker `lidar-lens-gb` = `gb/worker/src/index.js` with the
w2 change. Rollback: `/workspace/lidar-cvat/rollback-20261115-zerofix-prod/` (on the box). **Wiltshire stays undeployed:**
it has no near-0 m ground, so the shared `site/live-sw.js` change is on main only to keep the code in sync.

## Known issues (14 Nov 2026)

- Narrow (1-3 px) no-data seams where Scottish LiDAR survey tiles meet are still visible deep inside LiDAR-only areas. The seam bridging in `gb/gem15-route.js` runs only for tiles listed in the GEM-15 index (near coverage gaps), so tiles that are LiDAR on all sides are served as they are. Fixing it everywhere would mean bridging in the main LiDAR tile path or rebuilding the Scottish tiles.

### Seabed (live on production and live-test since 15 Nov 2026)

Off the coast, where neither LiDAR nor GEM-15 has a pixel, the live-test service worker fills tiles from EMODnet Digital Bathymetry DTM 2024 (mean-sea-level version, about 115 m, CC BY 4.0, not for navigation), cut at the coast with the OSM land polygons. `gb/seabed_prepare.py` and `gb/make_seabed.py` build Terrarium WebP tiles at zoom 5-10 (3,910 objects, about 125 MB, `gb-live-test/seabed/` in R2, index `seabed/index.json`); above zoom 10 the worker enlarges them. `gb/make_seabed_patch.py` levels the JNCC/Cefas Dogger Bank 2008 2 m multibeam strips (OGL) to EMODnet and builds zoom 12-15 patch tiles (5,475 objects, about 16 MB, `gb-live-test/seabed/mb/`). Markers in the blue channel: EMODnet 1 mod 4, multibeam 3 mod 4 (LiDAR 0, GEM-15 2). The page tints them blue-grey / grey-teal, shows "Seabed: about 115 m detail, not LiDAR, not for navigation", gives depth estimates relative to mean sea level in What's here? and the readout, and keeps them out of OD heights, measurements, profiles and the viewshed. `gb/config.js` and `gb/config-live-test.js` both have the `seabed` block, so `gb/make_sw.mjs` adds `gb/seabed-route.js` to both workers (production tiles under `gb/`, live-test under `gb-live-test/`). Coastline: `gb/make_coastmask.py` (OS Boundary-Line mean high water in Great Britain, OSM land polygons elsewhere) and `gb/pack_coastmask.py` build `coastmask2/` (8-bit land coverage, zoom 14 detail): LiDAR and GEM-15 are shown only on land, the seabed beyond. Isle of Man fix (15 Nov 2026): an OS outline whose bounding box merely covered a tile (Scotland's around the Isle of Man) used to turn the whole zoom 10 tile into one face, all land or all sea; such tiles now fall back to OSM (about 100 mask files changed: the Isle of Man, the Northern Ireland and French coasts, the Eddystone). South Cornwall / Beauly Firth fix (15 Nov 2026, Tim: "very south of cornwall penzance area looks odd"): the zoom 10 tile filter dropped every tile whose centre is south of 50 N outside the Channel Islands, so Land's End, the south of Mount's Bay and the Lizard (tiles 495-497_347) had no mask: grey slabs of unmasked LiDAR sea at zoom 10+, and aerial instead of LiDAR on land at zoom 5-9. Those tiles, the Smalls and Les Minquiers are now kept. A scan of every skipped tile with OSM land found no other British ones (the rest are Ireland and France). Separately, OS lines were cut exactly at a rounded tile box, so their ends could miss the box outline and leave no closed faces: the Beauly Firth (tile 499_311) became one land face. Lines are now cut to a larger box and noded with a square tile outline (small corrections also in Swansea Bay, the Humber and the Hebrides; 86 mask files changed in all). The worker keeps mask tiles in the `seabed-mask-v3` cache and finished tiles in `seabed-out-v6`, dropping older copies on activate. `npm run check:gb-viewer` pins the production build. Known data artefacts: survey-patch steps in EMODnet (e.g. west of Guernsey). Rollbacks: `/workspace/lidar-cvat/rollback-20261115-seabed-livetest/`, `/workspace/lidar-cvat/rollback-20261115-seabed-prod/`.

## Ireland, Phase A (live-test only, 16 Nov 2026, Tim t2277u; branch `grok/ireland-phase-a`, not on production)
- Terrain: GEM-15 over the whole island of Ireland (Republic and Northern Ireland) plus a 12 nm belt cut at the median line with
  Britain (France stays out). `gb/make_gem_mask.py` (MASKV=2) writes `gem15/mask-v2.json` = the published v1 cells (Britain
  unchanged, 0 removed) plus `ie` rows; `gb/gem15/stage_ie.py` warps the 26 GEM-15 COGs to zoom 13 (pyramid 12-6) under
  `gem15/ie/` (14,738 tiles, 588 MB), merging the published tiles where the two sets share a key. `gb/gem15-route.js` reads both
  indexes, starts GEM-15 at zoom 6 and never asks the LiDAR route for a wholly Irish tile. No Irish LiDAR yet (Phase B).
- Coast: `gb/make_coastmask.py` (COAST_TILES) over 130 Irish zoom 10 tiles with OSM land polygons, merged into a copy of the
  published mask by `gb/merge_coastmask_ie.py` as `coastmask3/` (coastmask2 left as it is); seabed stays EMODnet.
- Records: `gb/ireland/fetch_smr.py` + `build_smr.py` -> `ie/smr/{E10k}_{N10k}.json` (ITM 10 km cells, 164,989 records): the
  National Monuments Service SMR (CC BY 4.0) less 'Excavation - miscellaneous', '(present location)' moved objects and 27 records
  whose notes say redundant/duplicate; the NI SMR (HED, OGL) less non-antiquity, natural, findspot, folklore, place-name,
  duplicate and unlocated records. Shown in What's here? and as the 'Recorded monuments (SMR)' layer from zoom 12.
  Kept under `ie/`, not `layers/`, because the live-test Worker serves `layers/` from the shared bucket root.
- Search: `gb/towns-ie.json` (4,013 OSM places, ODbL; `gb/ireland/towns_ie.py`, `islands_rel.py`, `build_towns.py`), its own
  shard, fetched only over Ireland or when Great Britain has no match; Nominatim country codes add `ie`.
- Grid: over Ireland (config `ireland.poly`) the readout, copy, What's here?, field mode, 3D export and viewshed give the lettered
  Irish Grid (EPSG:29903, Helmert EPSG:1641) and ITM (EPSG:2157); search accepts 'O 15900 34671' and 'ITM 715827 734698'.
  Checked against pyproj to a few mm.
- All Ireland behaviour is keyed on `LENS_CONFIG.ireland`, so the production config builds without it; but `gb/gem15-route.js`
  and `gb/seabed-route.js` now expect `gem15/mask-v2.json`, `gem15/ie/` and `coastmask3/`, so those must be copied under `gb/`
  before any production build. `tests/gb-viewer-sync.mjs` fails on this branch (the shared bundle changed), as expected.

## Ireland, Phase B step 1: 1 m-and-finer Irish LiDAR (live-test only, 16 Nov 2026, Tim pt2289u; branch `grok/ireland-phase-b1`, not on production)

- Sources (Geological Survey Ireland open data, CC BY 4.0; heights OD Malin Head): GSI DCHG / Discovery Programme sites (1 m, and 0.1 / 0.25 m
  site grids), GSI Phase 2 (1 m, 2018), OPW Cork (0.125 m, block-averaged to 0.5 m), Westmeath County Council (0.25 m, block-averaged to 0.5 m).
  Not included: NYU Dublin (surface model only), OPW NASC, OPW 2 m and TII (2 m; deferred).
- Pipeline `gb/ireland/lidar/`: `dl.py` (803 zips, 10.3 GB) -> `convert.py` (DTM only, nodata/-99 to NaN, finer than 0.5 m averaged to ~0.5 m,
  whole-site rasters cropped to their 2 km index tile, 20 m ITM valid-fraction grid) -> `keep.py` (patches with under 1 km2 of ground dropped)
  -> `build.py` (zoom 17, one pack per zoom 14 tile; finer source first, then newer; edges within 16 px of a large gap blended into GEM-15
  with a smoothstep, pixels mostly GEM-15 carry the GEM-15 marker) -> `pyramid.py` (zoom 16-13 packs and `ie/lidar/index.json`).
- Packs: `ie/lidar/{z}/{X}_{Y}.pak` = the 64 zoom-z tiles under zoom z-3 tile X,Y: a 512-byte header of 64 x (offset, length) uint32 LE,
  slot = row*8 + col, then lossless Terrarium WebP tiles (1/64 m, blue 0 mod 4 = LiDAR). The service worker (`gb/gem15-route.js`, IEL)
  reads one tile with an HTTP range request (the Worker passes ranges through) and caches it; GEM-15 fills the rest of the tile as before.
- The readout and the What's here? card say "m OD Malin Head" inside the Irish outline (`odL` in `site/tools.js`).

## Ireland tidy (16 Nov 2026, before the production release, Tim pt2291u)

- Far-west streaks: the lens stretched the last column of its tile mosaic (texture clamp in the final shader, `site/lens.js`) wherever the
  view ran past the mosaic, which showed as horizontal streaks west of 11W. The shader now discards pixels outside the mosaic. The seabed
  also now reaches 16W: `gb/make_seabed.py` with `SEABED_WSEN=-16.0,49.0,-11.26,61.5` on EMODnet DTM 2024 MSL tiles D3 and E3
  (1,206 tiles, zoom 5-10; 11.25W is a zoom 5 tile edge, so none is shared with the main build), indexes merged with
  `gb/ireland/merge_seabed_index.py`; `bounds` west to -16.0.
- Ragged survey edges: `gb/ireland/lidar/build.py` now trims 2 px off every survey edge and drops LiDAR fragments under 20,000 px
  (about 1 ha at zoom 17) that do not reach the block margin. The seam blend moved to the GEM-15 side: no LiDAR pixel is changed; the
  LiDAR - GEM-15 offset at the edge (smoothed along it) is added to GEM-15 in the gap and fades out over 64 px (about 46 m), so the
  coarser zoom 13-15 packs still have a few pixels of blend. Those fill pixels carry the GEM-15 marker. Rebuilt packs go to
  `ie/lidar3/` (cache `ie-lidar-v3`, GEM out cache `gem15-out-v8`, seabed out `seabed-out-v11`); the step 1 packs under `ie/lidar/`
  are left as they were (rollback), and `ie/lidar2/` holds an unused first try (blend inside the LiDAR, which ate river banks).
- GEM-15 at zoom 14-17 (`gb/gem15-route.js`, everywhere, Scotland included): the zoom 13 tile is padded from its neighbours before the
  Catmull-Rom enlargement, so zoom 13 tile edges no longer show as crease lines in the relief views. Caches `gem15-out-v9`, `seabed-out-v12`.
- Texts: the GEM-15 and Ireland notes no longer say Irish LiDAR is still to come; the data note mentions the Irish LiDAR; the seabed
  label names the OSM coastline outside Great Britain. `gb/config.js` now carries Ireland for production; `tests/gb-viewer-sync.mjs`
  pins that build.

## GEM-15 v1.1 (live-test only, 6 Dec 2026, Tim pt2900u; branch `gem15-v1.1-livetest`, not on main or production)

GEM-15 v1.1 (`projects/climate-and-sustainability/assets/gem-15_v1_1`, COGs `gs://climate-and-sustainability/gem-15_v1.1.0`) adds a
multi-sensor DTM (Sentinel-1, NISAR, GEDI to about 51.6N), destripes the DSM and DTM and moves heights from EGM96 to EGM2008
(EPSG:3855). Same cells, CC BY 4.0, "This dataset is produced by Google". Heights are kept on EGM2008 as Google ships them.

- Paths: new versioned keys beside v1, which is left as it is: `gb-live-test/gem15-v11/` (index.json, mask-v2.json, `{z}/{x}/{y}.webp`,
  `ie/`) and `gb-live-test/ie/lidar-v11/` (index.json, `{z}/{X}_{Y}.pak`). `gb/config-live-test.js` `fallback.gemDir` /
  `fallback.ieLidarDir` make `gb/make_sw.mjs` rewrite those paths in the worker and bump caches (`gem15-tiles-v11`, `ie-lidar-v5`,
  `gem15-out-v11`, `seabed-out-v14`; old `gem15-tiles-` caches dropped). A config without `gemDir` (production `gb/config.js`) builds
  byte-identically to main, and `npm run check:gb-viewer` passes.
- GB (Scotland gaps, Isle of Man, Channel Islands, Fylingdales): `gb/gem15/build_v11.py WORK all` warps the 38 v1.1 cells to zoom 13
  and encodes exactly the published v1 tile keys (the original stage 2 build directory is no longer on the box), pyramid to zoom 8:
  16,873 tiles, 648 MB, same keys as v1 at every zoom.
- Ireland GEM-15: `EXIST_DIR=<GB v1.1 tiles> GEMV=v1.1 python3 gb/gem15/stage_ie.py` over the 26 Irish cells: 14,738 tiles
  (zoom 6-13), 534 MB, same keys as v1.
- Irish LiDAR seam: the raw Irish LiDAR is no longer on the box, so `gb/ireland/lidar/reseam_v11.py IN OUT GEMDIR` unpacks each
  published v1 pack with its 8 neighbours, keeps the LiDAR pixels as published (blue 0 mod 4) and recomputes the GEM-15 fill and the
  LiDAR-GEM seam blend against v1.1 exactly as `build.py` does; `pyramid_v11.py OUT` runs `pyramid.py` on the result. 943 zoom 17 packs,
  pyramid to zoom 13 (58,959 tiles), 1.39 GB, same packs and tiles as v1. Checked on three v1 blocks rebuilt against v1: identical
  LiDAR pixels and fill within 0.03 m.
- Accuracy against LiDAR at zoom 13 (`/workspace/gem15-v11-check/lidarcheck/`): Scottish LiDAR overview, 600 tiles, 22.4 million
  points: v1 RMSE 4.05 m, 72% within 2 m, 10.8% over 4 m; v1.1 RMSE 1.44 m, 93% within 2 m, 1.5% over 4 m, median 0.77 m below OD.
  68% bands for v1.1: about 1.0, 1.9, 3.1 and 6.0 m for slopes below 20, 20-35, 35-45 and over 45 degrees, so the +-2/4/10+ m bands in
  `site/lens.js` (shared with production) are kept, now conservative. Irish LiDAR, 321 tiles, 10 million points: v1 RMSE 2.37 m, per-tile
  offset (p5-p95) -3.0 to +2.1 m; v1.1 RMSE 0.96 m, -0.7 to -0.05 m. Ben Nevis summit (1,345 m): v1 tile 1,183 m, v1.1 1,343 m.
- Texts (live-test only): height readout "GEM-15 v1.1, EGM2008 estimate ... not OD"; About links the v1_1 catalog page and gives the
  v1.1 figures; credit and CC BY 4.0 unchanged. Fallback stays plain sepia, no hatching, clipped to 12 nm, nothing on France
  (`mask-v2.json` unchanged).

### GEM-15 v1.1 on production (6 Dec 2026, Tim pt2903u "Looks good make it live")

Verified on live-test first (see above). `gb/config.js` now carries the same changes as `gb/config-live-test.js`: `fallback.gemDir:'gem15-v11/'`,
`fallback.ieLidarDir:'ie/lidar-v11/'`, `ireland.lidarIndex:'ie/lidar-v11/index.json'`, the "GEM-15 v1.1, EGM2008 estimate ... not OD" readout and the v1.1 About text.
Production R2 keys (bucket `lidar-lens-scotland`): `gb/gem15-v11/` (index.json, mask-v2.json, `{z}/{x}/{y}.webp`, `ie/`) and `gb/ie/lidar-v11/` (index.json, `{z}/{X}_{Y}.pak`);
the v1 keys `gb/gem15/` and `gb/ie/lidar3/` are left in place for rollback. Cache names bumped by `gb/make_sw.mjs` (`gem15-tiles-v11`, `ie-lidar-v5`, `gem15-out-v11`, `seabed-out-v14`).
`tests/gb-viewer-sync.mjs` is re-pinned to the new config (`config.f6167179.js`) and `live-sw.js`.

### Fast upgrade for returning visitors (live TEST, 6 Dec 2026, Tim pt2904u "the cached copy ... is like treacle")
After the v1.1 rollout Tim's phone, in a browser that had used production before, was very slow; a fresh browser and live-test were fine. Headers were not the
cause (`index.html`, `live-sw.js`, `config.js` and every non-asset file are `no-cache, must-revalidate` with an ETag; only `assets/<name>.<hash>.js|css` are immutable).
The upgrade path was: the new worker installs, `skipWaiting()`s and activates, but it only counts as active once all three `activate` handlers have deleted their old caches
(`gem15-tiles-v1`, `gem15-out-v10`, `ie-lidar-v4`, `seabed-out-v13`: up to ~16,000 entries), and a worker that is still activating holds back every fetch of the pages it has claimed;
the old entries also keep every later cache lookup of the origin waiting behind the deletes. Cost grows with how much the browser had cached, so a heavy returning user is hit hardest.
"Reset to defaults" only resets display settings (look, mode, sun); it never touches the worker or Cache Storage.

`swFast:true` in a GB config (live-test only so far) makes `gb/make_sw.mjs` build a worker that:
- claims the clients in its only `activate` handler (nothing holds it in "activating");
- runs the old clean-ups, unchanged, in the background 3 s after each worker start, with `caches.delete` emptying a big cache in batches of 40 entries with 120 ms pauses
  (a later worker start finishes what a stopped one began);
- re-stores a cache hit (LRU touch) at most once an hour per entry, and trims each cache at most once per 30 s (it used to read every entry 2 s after every store).

`config-live-test.js` also carries a self-heal block: open the page with `?reset=1` (the "Clear this app's saved copy" link under About) to unregister every worker and delete every cache
of the site, then reload at the same #hash; and a watchdog that does the same once (never more often than every 10 minutes) if the worker is still installing, waiting or activating 25 s after load.
`tests/sw-fast-upgrade.mjs` (`npm run check:sw-fast`) checks production's worker and config are unchanged. To go live: add `swFast:true`, the self-heal block and the About link to `gb/config.js`, re-pin `tests/gb-viewer-sync.mjs`, then upload `gb/config.js`, `gb/assets/config.<hash>.js`, `gb/live-sw.js`, `gb/index.html` (last).

### Fast upgrade on production (6 Dec 2026, Tim pt2905u "Make it live")
`gb/config.js` now carries `swFast:true`, the "Clear this app's saved copy" link under About and the `?reset=1` / 25 s stuck-activation self-heal block (same behaviour as live-test; existing production/test differences kept). `tests/gb-viewer-sync.mjs` is re-pinned to `config.54c5d5f5.js` and the new `live-sw.js`. Verified on live-test first (see above).
