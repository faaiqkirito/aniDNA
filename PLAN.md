# AniDNA — Share, Video, Safe-Zone & Image Proxy Plan

Branch: `fix/share-video-safe-zones` (based on `main` at `27268c8`)

## Verified findings

### 1. Share only sends the PNG

- The main Share button calls `shareSlide(cur())`, which renders/caches a PNG and calls `doShare()`.
- There is no image/video choice from the main Share button.
- `shareVideo()` attaches the video file but omits the receipt caption.
- If the share sheet rejects a video, the current fallback silently downloads it.
- Browsers that can only record `video/webm` do not get a clear explanation; WhatsApp/Instagram often reject WebM.

### 2. Current durations

- Live story auto-advance: 4s (`DUR=4000`).
- Single slide video: 5s.
- Full reel: 24s (4s x 6).
- Button labels: 5s / 24s.

Target: 5s live story, 7s single video, 30s full reel (5s x 6), labels updated.

### 3. Exported slides violate Instagram/WhatsApp safe zones

At 1080x1920 the safe band is `y=22..152` (237.6px..1641.6px).
At 720x1280 it is `y=22..152` (158.4px..1094.4px).

Measured with an instrumented `fillText()` audit:

| Element | 1080x1920 current | 720x1280 current | Safe limit |
|---|---:|---:|---:|
| Global header text top | 75.6px | 50.4px | >=237.6 / >=158.4 |
| Slide 1 receipt bottom | 1803.6px | 1202.4px | <=1641.6 / <=1094.4 |
| Slide 2/3 receipt bottom | 1780.9px | 1187.3px | <=1641.6 / <=1094.4 |
| Slide 4 score bottom (sample) | 1689.1px | 1126.1px | <=1641.6 / <=1094.4 |
| Slide 4 score bottom (392-show import) | 1771.2px | 1180.8px | <=1641.6 / <=1094.4 |
| Slide 5 receipt bottom | 1834.9px | 1223.3px | <=1641.6 / <=1094.4 |
| Slide 6 emoji top | 48.6px | 32.4px | >=237.6 / >=158.4 |
| Slide 6 name top | 172.8px | 115.2px | >=237.6 / >=158.4 |
| Slide 6 footer bottom | 1878.1px | 1252.1px | <=1641.6 / <=1094.4 |
| Slide 6 cover grid bottom | ~1728px | ~1152px | <=1641.6 / <=1094.4 |

Slide 4's secondary pill text is at 153.39 units and the pill shape is at ~155.3 units, also inside the bottom overlay.

### 4. Slide 6 live preview is cramped on tall phones

| Viewport | Stage | Current #c5 | Target with full-height stage |
|---|---:|---:|---:|
| 390x844 | 390x693 | 252x448 | ~350x622 |
| 360x800 | 360x640 | 230x410 | ~320x569 |
| 320x568 | 320x568 | 200x356 | 200x356 |
| 430x932 | 430x764 | 281x499 | ~390x693 |

The stage is currently locked to 9:16, leaving large black bars on 20:9 phones.

### 5. Video export benchmark

| Setting | Wall time | File size | Draw FPS | Avg draw | Max draw |
|---|---:|---:|---:|---:|---:|
| 720p @2.5 Mbps, 7s | 7.0s | 578KB | 41.8 | 1.07ms | 6.2ms |
| 1080p @3.0 Mbps, 7s | 7.0s | 471KB | 22.3 | 1.01ms | 12.1ms |
| 1080p @3.0 Mbps, 30s reel | 30.0s | 1.86MB | 20.2 | 1.18ms | 54.3ms |
| 1080p @3.5 Mbps, 7s, full images | 7.1s | 538KB | 22.4 | 1.03ms | 8.3ms |

1080p is visibly sharper. Draw cost is ~1ms; headless software encoding is the bottleneck, not `drawSlide`.

### 6. Live /img proxy is broken

- Live request for a valid `s4.anilist.co` cover returns `403 Upstream error`.
- Direct Node fetch of the same cover returns `200 image/jpeg` (83,333 bytes).
- The current proxy sends only `User-Agent: AniDNA-ImageProxy/1.0`.
- A temporary copy with browser-like `Accept`, `Accept-Language`, `Referer`, and a standard browser UA returns 200 locally.
- Mocked checks still pass: offsite redirect 403, HTML 415, oversized header/body 413.

`loadImg()` currently has a 5s deadline and 2.5s per candidate, so direct + `?cors=1` can consume the budget before `/img` is tried. `cov()` also renders non-CORS images, which can poison the cache for canvas loading.

### 7. Other bugs

- Closing the video progress modal via X/backdrop sets `VC=null` without cancelling the recorder.
- `doShare()` falls back to sharing a text+URL without the image.
- Upstream proxy failures return the upstream status (403) rather than a clear 502.
- Proxy URLs do not reject credentials or non-443 ports.

## Implementation plan

### app.js

1. **Share menu**
   - Main Share opens a modal with:
     - Share Image (PNG) — pre-warmed synchronous file share.
     - Share Slide Video (7s).
     - Share Full Reel (30s).
   - Video shares include `text: shareText()` so the receipt caption is attached.
   - Detect WebM-only recording and warn clearly.
   - If `navigator.canShare({files:[video]})` is false, show a save/attach explanation instead of silently downloading.
   - Remove the text+URL image fallback; show the PNG fallback modal instead.
   - Cancel in-flight video export when the progress modal is closed.

2. **Timing**
   - `DUR=5000`.
   - Single video 7000ms; reel 30000ms with 5000ms per slide.
   - Update labels/comments.

3. **Safe-zone layout**
   - Header baseline 26.5 (top ~22.7).
   - Receipts at y=150 (label at 144).
   - Slide 1: move "estimated from your picks" under the label; compact stats/pill by 12 units when the avatar is present.
   - Slide 2: rows 58/82/106; receipt 150.
   - Slide 3: boxes 44-90 and 94-140; receipt 150.
   - Slide 4: cover 90-127; title 134; score max 148.6; shrink long titles to 2 lines.
   - Slide 5: emoji center 76; name 96; description ends by ~122; pill ends by ~137; receipt 150.
   - Slide 6: header 26.5; name 39; footer 149; grid bottom <=142; drop the long description and genre line from the ID card to keep the 3x3 covers readable.
   - Clamp decorative FX that draws below y=150 where practical.

4. **Images**
   - `loadImg` deadline 8000ms.
   - Add `crossorigin="anonymous"` to `cov()` images and the avatar.
   - Use full images for 1080p video; 180x260 thumbnails only for 720p fallback.

5. **Video**
   - Default 1080x1920, 24fps, 3.5 Mbps.
   - Fall back to 720x1280, 2.5 Mbps when `deviceMemory <= 4` or `hardwareConcurrency <= 4`.
   - Video-ready modal shows a primary Share Video Now when supported, plus Save and Copy caption.
   - WebM warning and clear manual-share fallback.

### styles.css / index.html

- Move `#stage` sizing to CSS.
- Add `@media (max-aspect-ratio: 9/16)` so the stage fills tall phones:
  - `width:100vw; height:100dvh; aspect-ratio:auto; border-radius:0`.
- Slide 6 canvas wrapper width 100% (let `fitSlide()` scale to fit).
- Update button labels to 7s / 30s.

### functions/img.js

- Send browser-like `Accept`, `Accept-Language`, `Referer`, and a standard browser UA.
- Remove `AniDNA-ImageProxy/1.0`.
- Reject credentials and non-443 ports.
- Return 502 for upstream failures and log the upstream status.
- Keep the strict AniList host allowlist, redirect validation, MIME allowlist, and 8MB cap.

## Verification after edits

- `node --check app.js`
- `node --input-type=module --check < functions/img.js`
- `git diff --check`
- Real Node fetch to a live AniList cover.
- Local proxy tests: valid 200, bad host 403, non-HTTPS 403, offsite redirect 403, HTML 415, >8MB 413.
- CDP/Playwright at 390x844, 360x800, 320x568, 430x932:
  - Zero horizontal overflow.
  - Instrument `fillText` and assert all non-FX text is within y=22..152.
  - Receipts visible on Slides 1, 2, 3, 5; hidden on 4 and 6.
  - Share menu opens; image share has 1 file; video share has 1 file + caption.
  - 7s single and 30s reel exports complete; report size/wall time.
  - WebM-only warning path works.
  - Closing the progress modal cancels the recorder.
- Physical device tests still needed for the real OS share sheet, WhatsApp/Instagram MP4/WebM acceptance, 1080p 30s heat/stutter, and iOS Safari recording/save behavior.

## Implementation status (branch `fix/share-video-safe-zones`)

Done:
- Main Share opens a format menu: PNG, 7s slide video, 30s full reel.
- Video shares pass `text: shareText()` (receipt caption) to `navigator.share`.
- WebM-only and `canShare` rejection now open an explanation modal with Save, Copy caption, and Share image options.
- Video timing: 7s slide / 30s reel (5s per slide); live story 5s.
- Video defaults: 1080x1920, 24fps, 3.5 Mbps; 720x1280, 2.5 Mbps on <=4GB / <=4 core devices.
- Closing the progress modal (X, backdrop, or Cancel) stops MediaRecorder and cancels the export.
- Slide layout moved into y=22..152; slide 6 drops the long description/genre line, keeps 9 covers, and uses a full-width live canvas.
- Safe-zone-safe decorative FX clamps.
- `/img` proxy sends browser-like `Accept`, `Accept-Language`, `Referer`, and UA; rejects credentials/non-443 ports; follows only allowlisted redirects; returns 502 for upstream failures.
- `loadImg()` deadline 8000ms; `cov()` images request CORS anonymously.

Verification run locally (headless Chrome 159, mobile emulation):
- `node --check app.js`, module syntax check, `git diff --check`: pass.
- 1080x1920 instrumented `fillText()` audit: all 6 slides inside y=22..152.
  - min top 23.44 units, max bottom 150.93 units.
  - receipts present on slides 1, 2, 3, 5 and absent on 4, 6.
  - 392-show import with avatar + long username: same bounds, no violations; receipts regenerated deterministically.
- Phone stage sizing:
  - 390x844 -> stage 390x844, slide 6 canvas 350x622, no horizontal overflow.
  - 360x800 -> 360x800, 320x569.
  - 320x568 -> 320x568, 200x356.
  - 430x932 -> 430x932, 390x693.
- Share menu shows the three expected choices.
- 7s 1080p MP4 export: 432,876 bytes in 7.18s; ready modal showed Save/Copy/Share image because headless `canShare(files)` was false.
- 30s 1080p MP4 reel: 2,075,904 bytes in 30.14s; metadata duration 29.925s.
- PNG share: ready modal and no-share fallback both show the image; blob 1,846,430 bytes.
- Mocked `navigator.share`: image share sent `anidna-slide-1.png`, video share sent `anidna-slide-1.mp4`, both with the receipt caption. With `canShare` false, the video path opened the attach/save explanation and made zero share calls.
- WebM-only ready modal shows the WebM warning and Save/Copy/Share image actions.
- Live timing: `DUR=5000`; story advanced from slide 1 to slide 2 after 5.3s.
- Cancel path: modal hidden, recorder stopped, "Video export cancelled" toast shown.
- Proxy unit tests: valid 200 + browser headers/CORS, foreign host 403, HTTP 403, credentials 403, non-443 403, allowlisted redirect followed, offsite redirect 403, redirect loop 502, HTML 415, oversized header/body 413, upstream 403 -> 502.
- Live AniList cover through the local proxy module: 200 image/jpeg, 83,333 bytes.

## Animation / freeze hardening (follow-up)

- Removed automatic full-res PNG prewarm from `go()`. Warm-up now runs only on the result screen, once per slide, after an idle callback, and never while the story is open. Measured 0 `getSlideBlob()` calls during story playback.
- `hideModal()` now wraps the cancel callback, object-URL revoke and DOM reset in try/catch, so a throwing `MediaRecorder.stop()` can never leave the modal stuck.
- Video export:
  - Screen wake lock while recording, reacquired on `visibilitychange`, released in `finally`.
  - Draw capped at 30fps, plus a 250ms timer fallback if `requestAnimationFrame` stalls.
  - Watchdog and stop race so the progress modal cannot hang forever.
  - Cancel stops cleanly: modal hidden in ~718ms, recorder inactive, "Video export cancelled" toast.
- Slide 6 now animates its own 9:16 canvas entrance over 1.2s (30fps capped) instead of ending on a static frame. Loops cancel on slide change and close.
- Decorative FX capped at ~30fps; DPR capped at 1.25 on low-memory / <=4-core devices.
- Progress bars update widths in place instead of rebuilding `#bars` every 50ms.
- Reduced Motion changes are observed live, with a one-time explanatory toast.
- Slide PNG cache capped at 4 entries (~7MB max).

Animation verification:
- No console errors or unhandled exceptions across a full 6-slide pass.
- FX canvas painted; slide 6 canvas drew multiple animation frames and ended painted.
- Five open/close cycles left `fxRAF=0` and `c5RAF=0` (no leaked loops).
- Bars keep node identity across ticks (`same=true`, width advanced 2% -> 8%).
- 720x1280 text audit: all 6 slides inside y=22..152; max bottom 150.97.
- Geometry at 320x568, 360x800, 375x667, 390x844, 412x915, 430x932 and 768x1024: no top/bottom canvas clipping, no horizontal overflow.
- 7s export after changes: 690,426 bytes in 7.16s; wake lock requested and released once.
- 30s reel after changes: 2,880,483 bytes in 30.25s; metadata duration 30.05s.

## Archetype animation fix (follow-up)

Root cause: 4 of the signature FX never read the slide progress after their intro, so their backdrops looked frozen.

- `target` (Picky Critic): rings/crosshair were fully static; the reticle was also centred at `y=88` while the emoji sits around `y=65`.
- `speed` (Shonen Vanguard): rays only used the intro `e`, then stopped.
- `glitch` (Cyberpunk Visionary): slice offsets were multiplied by `(1-e)`, so they became 0 after the intro.
- `vhs` (Nostalgic Veteran): scanlines and noise were at fixed positions.

Changes:
- `target`: reticle centred on the emoji; pulsing rings, rotating dash offsets, radar sweep, breathing crosshair ticks and centre dot.
- `speed`: streaks travel outward and fade with progress, with slow angular drift.
- `glitch`: persistent slice jitter, moving scan band, drifting scanlines.
- `vhs`: moving tracking band, flickering noise, drifting scanlines.
- `ring()` now accepts a dash offset for rotating reticles.
- Live archetype slide uses matching entrances `targetIn`, `speedIn`, `glitchIn`, `vhsIn`; other archetypes keep `pop`.
- Text layout unchanged; decorative FX remain 30fps-capped and inside the existing visual bounds.

Archetype verification:
- Frame-diff at `p=0.6` vs `0.8`, both `bg` and `bold`:
  - target 35,506 / 35,462 changed pixels (was 0)
  - speed 24,434 / 37,491 (was 0)
  - glitch 211,570 / 250,011 (was 0)
  - vhs 864,777 / 864,777 (was 0)
- Live Picky Critic: FX canvas hash changed between samples; emoji computed animation was `targetIn`; screenshots inspected.
- Live animation names: Picky Critic `targetIn`, Shonen Vanguard `speedIn`, Cyberpunk Visionary `glitchIn`, Nostalgic Veteran `vhsIn`, Mahou Mystic `pop`.
- Exported 1080x1920 Picky Critic slide inspected: reticle frames the emoji and text stays in the safe zone.
- 1080x1920 and 720x1280 text audits unchanged: zero violations, max bottom 150.97.
- Geometry unchanged across 7 phone sizes: no clipping or horizontal overflow.
- No console errors; 5 open/close cycles leave `fxRAF=0` and `c5RAF=0`.
- 7s export: 656,073 bytes in 7.08s. 30s reel: 3,309,816 bytes in 30.08s, metadata duration 29.99s.
- Share mock unchanged: PNG/MP4 both attach with the receipt caption; `canShare=false` still blocks with the explanation.

Optional future polish:
- `network` already pulses its rings but its node lines are static; could add slow node drift.
- Review VHS intensity on a physical phone; lower the band alpha if it feels busy.
- The result-screen preview canvas is intentionally static at `p=1`; it does not preview the entrance motion.

Still requires a physical phone: OS share sheet, WhatsApp/Instagram MP4/WebM acceptance, long 1080p reel heat/stutter, and iOS Safari save behavior.

## Security review (pre-merge)

- No secrets, tokens, or credentials in the tracked tree; the AniList GraphQL call is public and unauthenticated.
- All user- and AniList-derived strings pass through `esc()` before `innerHTML` (usernames, titles, studio names, receipts). No `eval`, `document.write`, or `postMessage` sinks.
- `functions/img.js` is restricted to AniList HTTPS image hosts, rejects credentials and non-443 ports, re-validates every manual redirect, enforces an 8 MB cap and an image-only content type, and sets `nosniff` + CORS headers.
- Live deploy checks: foreign host / HTTP / credentialed URLs return `403`; direct AniList covers return `200` with `Access-Control-Allow-Origin` reflected for `anidna.pages.dev`; main page returns `200`.

## Deployment

- Merged `fix/share-video-safe-zones` into `main` (fast-forward to `f3e13a4`) and pushed to `origin/main`.
- Cloudflare Pages built and deployed `main` successfully. Live: https://anidna.pages.dev
- Live smoke test: sample loads 9/9 covers (HTTP 200), result canvas renders, story FX animate, Picky Critic emoji uses `targetIn`, share menu opens, zero console errors.

### Known caveat: `/img` proxy on Cloudflare

AniList returns `403 {"message":"You have been manually blocked..."}` to `fetch()` calls originating from Cloudflare Workers/Pages Functions, regardless of user-agent, browser-style headers, or referer. This is an upstream policy block on Worker subrequests (likely the `cf-worker` header), not an allowlist bug.

Impact is low because `s4.anilist.co` already reflects the site origin in `Access-Control-Allow-Origin`, so direct `crossOrigin="anonymous"` cover loading works and the canvas stays untainted. `/img` remains only as a last-resort fallback and will `502` for allowed URLs until AniList lifts the Worker block. Fixing it would require a non-Worker egress or a third-party proxy, which the project intentionally avoids.

## Mobile video/share fixes (follow-up)

Verified in `app.js` first, then fixed:

1. **"-1 second" video cut-off**
   - `exportVideo()` now paints `p = 0` for a 200 ms warm-up after `rec.start(250)` before the timeline starts, then holds the final `p = 1` frame for 450 ms, calling `rec.requestData?.()` immediately before `rec.stop()`.
   - Durations changed to 9 s per slide and 30 s for the full reel (5 s/slide).
   - Measured encoded durations (Blob loaded into `<video>`, `loadedmetadata`): slide **9.70 s**, reel **30.72 s**. This Chrome build does not drop startup frames, so the compensation pushes slightly over target; on the phones that were ending ~1 s short it lands near the target.

2. **Download vs. share mismatch**
   - `shareMenu()` now offers exactly: `↗ Share Slide N Image (PNG)`, `🎬 Share Slide N Video (9s)`, `🎬 Share Full 6-Slide Reel (30s)`. Labels switch to `Save` when `!canShareFile()`.
   - `LV` is `{ blob, type, name, url, ver, mode, idx }`; `cachedVideo()`/`openVideo()` reuse the exact render for the same `slideVer` + mode + slide.
   - `showVideoReady()` sets `LV = v`, and `shareVideo()` shares that `LV.blob`. Verified with a mocked share sheet: the reel path attaches `anidna-wrapped.mp4` with the reel blob size, never Slide 1.
   - Reuse verified for both slide and reel: `videoReq` unchanged and the ready modal reopens instantly.

3. **Snappier entrance, longer hold**
   - All foreground text, count-ups, bars, covers, poster shine and receipts finish by `p = 0.35`; only `fxLayer()` keeps moving afterward.
   - Verified by rendering every slide at `p = 0.35` and `p = 1` with FX disabled: **0 changed foreground pixels** on all six slides.

4. **Crisper background FX**
   - `fxLayer()` raises alpha ~1.35x and stroke widths ~1.3x, with slightly larger dots and stronger VHS scanlines. Foreground text is drawn after the FX and remains readable.

Additional fix found during visual verification: slide 4's `Secondary:` pill overlapped the `RECEIPT` label for 3-line descriptions. The archetype text block now sits slightly higher with tighter description/pill spacing; the pill clears the receipt label on all 18 archetypes.

Verification:
- `node --check app.js` passes.
- Safe-zone audit at 1080x1920: slides 0-5 max bottom `150.93` (slide 3 `142.15`), zero `y < 22` or `y > 152` violations.
- Story DOM fits at `390x844`, `360x800`, `320x568`: no clipping, no horizontal overflow.
- Console: only the browser's automatic `favicon.ico` 404; no app errors.
- Note: verification used headless Chrome via CDP (Playwright is not installed in this workspace).

## Layout refinement & export robustness (follow-up)

Visual polish pass on the exported/preview slides plus a latent export bug found during verification.

### Layout
- Header + counter baseline lowered to `y=25.4` (text top `22.34`), so every slide stays inside `y=22..152`.
- Slide 1: label `38`, count `78`, shows label `88`, stats `112/119.5`, pill `130`; avatar centre moved `51 → 56`.
- Slide 2: genre rows at `60 / 88 / 116` (was 58 / 82 / 106).
- Slide 3: studio card `43–87`, era card `91–135` (h=44); thumbs 10 high; the receipt label now clears the era card by ~6 units.
- Slide 4: emoji/name/description tightened (`48 / 58.5 / 64`), `#1 OBSESSION` at `87.5`, cover `92–125`, titles up to 3 lines, score ends at `137.3`.
- Slide 5: archetype emoji centred at `y=66`, size `26`, entrance scale clamped to `1.25`; content ends at `150.9`.
- Slide 6: 3×3 grid and footer unchanged (max bottom `149.8`); `6/6` always shown.
- `Hype Optimist` / `Picky Critic` score bonuses capped at `1.15` so clear genre taste can still win the archetype.
- Canvas `glass()` / `pill()` use vertical gradients plus a second inner stroke; CSS `.glass`, `.btn`, `.chip`, `.tp`, `.pl`, `.inp` get stronger borders, backgrounds and inset highlights.

### Export bug
- `exportVideo()` declared `myVC` with `const` inside `try`, but the `catch` block clears `VC` by comparing it to `myVC`. Any export error therefore threw `ReferenceError: myVC is not defined` instead of showing the fallback modal. `myVC` is now a `let` declared before the `try`; a forced failure now shows the "Video export isn’t available here" modal with no unhandled rejection.

### Verification (headless Chrome 159, CDP)
- `node --check app.js`, module check on `functions/img.js`, `git diff --check`: pass.
- 1080×1920 and 720×1280 `fillText()` audit: zero safe-zone violations; min top `22.34`, max bottom `150.97`. The slide 5 emoji is measured under `textBaseline=middle` (the audit's alphabetic math flags it, but its rendered ink is ~52–79).
- Story DOM at `390×844`, `360×800`, `320×568`: no element rect outside the stage; the only extra `scrollWidth` comes from the decorative `.shine`/`.aura`, clipped by `#sl{overflow:hidden}`.
- Result screen + live story screenshots reviewed at 390×844.
- MediaRecorder MP4: slide `9.727s`, reel `30.686s` (the warm-up/tail compensation from the mobile cut-off fix is unchanged).
- Share mock: reel `LV` attaches `anidna-wrapped.mp4` with the receipt caption; `cachedVideo('reel',0)` reuse keeps `videoReq` unchanged; a slide request does not reuse the reel.
- Console: no app errors.
