# Wiltshire deploy notes

Do not deploy from a pull request. Build and test locally, review, then upload and deploy from the machine that already has the Cloudflare credentials.

The Worker source is `worker/wiltshire/src/index.js` for both production (`lidar-lens-public`) and live-test (`lidar-lens-public-live-test`). `wrangler.jsonc` is gitignored. Copy the example in this folder to `wrangler.jsonc` in this folder before `npx wrangler deploy`. Both examples set `worker-src 'self'` only by deploying this source; the policy change is in `src/index.js`, not in the wrangler file. Nothing else in the Content-Security-Policy is loosened.

Bucket: `lidar-lens-wiltshire`.

`SHARED` (same on both Workers) is `^(terrain/|layers/(rec|ctx)/)`. Those keys stay at the bucket root and are shared. Every other key is read under the Worker's `SITE_PREFIX`. If the Worker that is already live has a different `SHARED`, `HER_BBOX` or rate-limit binding, copy that value and change only the name and `SITE_PREFIX`.

## Production catch-up (`lidar-lens-public`, prefix `public/`)

This brings the live Wiltshire page onto current main: six presets, Combined VAT as the opening view, the height-precision fix, time limits on outside requests, the Field loading chip, and the in-app browser search fix. Tim approved the opening view and the six presets.

```
npm ci
node scripts/build_site.mjs configs/wiltshire.js
```

Upload the viewer files from `dist/` to `public/` in `lidar-lens-wiltshire`. Upload `index.html` last. Do not replace `terrain/`, `layers/rec/` or `layers/ctx/`. With rclone, from `dist/`:

```
rclone copy . r2:lidar-lens-wiltshire/public --exclude index.html --exclude _headers --transfers 16
rclone copyto index.html r2:lidar-lens-wiltshire/public/index.html
```

`scripts/upload_r2.py` does the same if the local folder is a copy of `dist/` whose relative paths are the object keys and you pass the prefix yourself (copy `dist/` into a `public/` directory, then upload that directory's contents under `public/`).

Then redeploy the Worker so the CSP change is live. From `worker/wiltshire/`:

```
cp wrangler.example.jsonc wrangler.jsonc
# set account_id, and copy any live var that differs from the example
npx wrangler deploy
```

Old hashed files can stay in the bucket. Restoring the previous `public/index.html` is a full viewer rollback.

## Red–cyan 3D trial (live-test only)

The Wiltshire configs set `anaglyph:true`. That adds a **Red–cyan 3D** tick under Visualisation (red lens on the left eye). It is not on the Great Britain lens. Do not deploy this to Wiltshire production or to lidarlens.sarsen.org from a pull request. Try it on live-test first.

Build the live-test viewer (same tiles as production; nothing under `terrain/` is replaced):

```
npm ci
node scripts/build_site.mjs configs/wiltshire-live-test.js
```

Upload `dist/` to `public-live-test/` in `lidar-lens-wiltshire`, `index.html` last. With rclone, from `dist/`:

```
rclone copy . r2:lidar-lens-wiltshire/public-live-test --exclude index.html --exclude _headers --transfers 16
rclone copyto index.html r2:lidar-lens-wiltshire/public-live-test/index.html
```

The live-test Worker is already `lidar-lens-public-live-test`. Redeploy it only if its source changed; this trial does not change `worker/wiltshire/src/index.js`. It is then at `https://lidar-lens-public-live-test.tim-daw.workers.dev/`. Leave `PUBLIC_INDEX` unset and do not set `PASSWORD`. Do not point production DNS at it.

Open Silbury Hill or Avebury, tick **Red–cyan 3D**, and look with the red lens over the left eye. Banks and the hill should come out of the screen; ditches should sink back. **3D depth** is low / medium / strong. To take it off live-test, upload the previous `public-live-test/index.html`.

## Live-test (`lidar-lens-public-live-test`, prefix `public-live-test/`)

Same tiles and record chunks as production (they match `SHARED` and are not copied). Its own viewer files.

```
node scripts/build_site.mjs configs/wiltshire-live-test.js
```

Copy the sidecar files the build does not produce, from the production prefix, once:

| From | To |
|---|---|
| `public/prow.geojson` | `public-live-test/prow.geojson` |
| `public/coverage_outline.geojson` | `public-live-test/coverage_outline.geojson` |
| `public/scheduled_monuments.geojson` | `public-live-test/scheduled_monuments.geojson` |
| `public/layers/index.json` | `public-live-test/layers/index.json` |
| `public/data/ostn_grid.json` | `public-live-test/data/ostn_grid.json` |

`models.json` and `nhle_places.json` are in `dist/` and go up with the viewer. Then upload `dist/` to `public-live-test/` the same way as production, `index.html` last.

Deploy the new Worker once, from `worker/wiltshire/`:

```
cp wrangler.live-test.example.jsonc wrangler.jsonc
# set account_id
npx wrangler deploy
```

It is then at `https://lidar-lens-public-live-test.tim-daw.workers.dev/`. Leave `PUBLIC_INDEX` unset and do not set `PASSWORD`. Do not point production DNS at it.

Far-horizon tiles are not in `SHARED`. Production reads `public/far/…` and live-test reads `public-live-test/far/…`.

## Far horizon tiles

Build them with `scripts/build_far_tiles.py` (OS Terrain 50 national zip, ASCII grid). The page loads nothing from `far/` until Far horizon is pressed.

```
python3 scripts/build_far_tiles.py --terr50 terr50_gagg_gb.zip --out far-tiles --write
```

Upload the contents of `far-tiles/` (`index.json`, `9/…`, `10/…`) to `public/far/` for production, or `public-live-test/far/` to try them on the live-test Worker first. `names.json` is written into `dist/far/` by `scripts/build_site.mjs` from `site/vendor/far-names.json`; upload that beside `index.json`. Do not set a `Content-Encoding: gzip` on the `.i16.gz` tiles: the worker inflates them itself. `index.json` and `names.json` are revalidated; the tiles are cached.
