# Browser workflow

Use agent-browser for inspection and real input. Check the installed CLI with `agent-browser skills get core` and `agent-browser record --help`.
The bundled `scripts/present.mjs` helper installs an isolated presentation overlay; it does not change application source.
Run Node through mise where Node is mise-managed.

## Prepare the live overlay

Set `skill_dir` to the directory containing this skill and choose an isolated session:

```sh
recording_dir=$(mktemp -d)
session=screen-recording-browser
node "$skill_dir/scripts/present.mjs" init --out "$recording_dir/presentation.js"
# Warm up a fresh/recently-closed session with --init-script (and any --args) already attached
# so agent-browser does not relaunch Chromium twice on the second open.
agent-browser --session "$session" \
  --init-script "$recording_dir/presentation.js" open "about:blank"
agent-browser --session "$session" open "$app_url"
agent-browser --session "$session" set viewport 1280 800
agent-browser --session "$session" snapshot -i
agent-browser --session "$session" mouse move 24 24
```

Choose a viewport appropriate for the application. Keep browser capture
**headless** on the user's host machine (zero host display privacy exposure).
Only add `--headed` for external window/display capture **inside a clean
isolated `rc` VM/container** (never on the user's personal desktop)—and pass
`--args "--disable-features=Translate"` (plus `"translate": { "enabled": false }`
in temporary Chrome Preferences) on headed Chrome so native translation popups
never cover the top-right UI.
For already-connected Electron or headed Chrome sessions (`agent-browser connect <port>`),
`--init-script` does not run automatically; call `present.mjs inject --session "$session"`
instead.
Use `present.mjs hide --session "$session"` / `present.mjs show --session "$session"`
when taking clean static screenshots inside the same browser session.
Before starting a take, blur lingering focus (`document.activeElement?.blur()`)
and dismiss any menus left open during preflight so `:focus-visible` outlines or
stale popovers do not appear on frame 0.
For PR acceptance recordings, keep raw browser captures free of in-page step
banners and post-composite step labels in an external top bar with
`render-recording.mjs --top-bar` (if you do show live step pills via
`present.mjs step`, pass `--label-position bottom` when top toolbars/tabs are
under test).

The default PNG cursor is 32 CSS pixels with hotspot `(0, 0)`; `init --help` lists custom cursor and hotspot options.
Anchor the pointer after the last full navigation before each take. The overlay reads a real move event and refuses movement from an unknown starting position.

### Mobile and narrow viewports (window minimum-width trap)

Whenever the actual browser or Electron window is wider than the rendered page
viewport—because of a window minimum-width constraint (such as Chromium's
500 CSS px `BrowserView` minimum, an Electron app's `minWidth`, or an OS window
manager limit) or a mismatched `--window-size`—a window-level screencast such as
`Page.startScreencast` captures the full wider window (with an empty blank strip
on the right). If the recorder then scales that frame to the narrower requested
viewport width, the output video is non-uniformly squished horizontally with a
full-height blank band on the right.

In Chromium (`agent-browser`), the browser window enforces a **500 CSS px**
minimum width—verified on macOS even in headless mode, and also applicable to
headed or `--headless=new` windows on Windows and Linux. Launching
`agent-browser` with `--args "--force-device-scale-factor=2,--window-size=430,932"`
and `set viewport 430 932` (or `390 844`) lays out the page at `430px` on the
left side of a `500px` window (leaving a `70px` uniform blank strip on the
right), and `agent-browser`'s encoder scales the `500×932` capture down to
`430×932`, horizontally squishing / vertically stretching content by
`430/500 = 0.86×` (`1.16×` vertical stretch) with the rightmost ~14% as an empty
uniform band.

For unstretched **60 fps** mobile-breakpoint browser recordings, keep the target
viewport width at or above the window's minimum width and matched to
`--window-size` (for Chromium/`agent-browser`, `width >= 500`):

```sh
agent-browser --session "$session" \
  --args "--force-device-scale-factor=2,--window-size=500,900" \
  --init-script "$recording_dir/presentation.js" open "$app_url"
agent-browser --session "$session" set viewport 500 900
```

Matching `width >= 500` across `--window-size` and `set viewport` keeps true
60 fps `Page.startScreencast` capture, fills 100% edge-to-edge, and preserves an
exact `1.000` aspect ratio with zero stretching.

When a narrower viewport (`< 500px`, such as `390×844`) is strictly required,
choose one of these tradeoffs instead of combining `--force-device-scale-factor=2`
with a viewport narrower than the window minimum width:

- **Prefer native simulator or device capture** (see [Platform control and capture](platforms.md)) when both exact `< 500px` mobile geometry and 60 fps fluidity are required.
- **Accept screenshot-cadence browser capture**: omit `--force-device-scale-factor=2` and use `set viewport 390 844 2`. This avoids non-uniform stretching, but falls back to `capture: "screenshots"` (~18 fps instead of true 60 fps screencast); report that cadence limit.

## Label and interact

```sh
node "$skill_dir/scripts/present.mjs" step --session "$session" \
  --index 2 --total 5 --text '输入错误密码，检查错误提示'
node "$skill_dir/scripts/present.mjs" click --session "$session" --selector '@e3'
agent-browser --session "$session" fill '@e3' 'example input'
agent-browser --session "$session" snapshot -i
```

Use fresh observed selectors. `present.mjs` automatically skips `scrollintoview`
when the target bounding box is already fully visible inside the viewport (or
pass `--no-scroll` explicitly to preserve framing from `present.mjs scroll`),
measures distance, performs real eased mouse movement, checks the target again,
then uses agent-browser's normal click with obstruction checks. When clicking
items inside animated popovers or dropdowns, wait briefly for CSS enter/scale
transitions to settle so the target does not move mid-approach.
It calculates the shared distance-based duration and schedules about 60 movement steps per second.
Use it for each recorded click; `hover` performs the same approach without clicking,
and `drag --from-selector/--from-x --from-y --to-selector/--to-x --to-y` performs
an eased pointer drag while holding the primary button.

Use `scroll` for recorded scrolling. With no selector it sends real wheel input
over one agent-browser stream connection. Pass a visible scroll-container
selector to animate that container directly on browser animation frames; this
is the reliable path for Electron CDP. Combine `--selector` with `--x/--y` or
`--keep-pointer` when you want container-animated scrolling without parking the
cursor in the center of the container:

```sh
node "$skill_dir/scripts/present.mjs" scroll --session "$session" \
  --selector '[data-testid="conversation"]' --delta-y 720
node "$skill_dir/scripts/present.mjs" scroll --session "$session" \
  --delta-y=-420 --duration-ms 650
```

Positive `--delta-y` scrolls down; positive `--delta-x` scrolls right. The
default duration scales from 450 to 1200 ms with the requested distance. Keep
the pointer over the intended region, let the scroll settle before the next
click, and verify the resulting content position. Do not replace it with one
large `agent-browser scroll` or `mouse wheel` event in a polished take.

The reported `scroll.duration` excludes pointer travel and setup. Container
results include the actual `deltaX` and `deltaY`, which can be smaller at an
edge. Wheel results report input dispatch; check the application's response.
If nested containers share a snapshot reference's box, use a CSS selector to
identify the intended container; the helper refuses an ambiguous match.
The wheel path needs Node.js 22.15+ and an enabled session stream (`agent-browser
stream enable`). Do not start a separate CLI process for each animation step.

The scheduling follows the browser's [animation-frame timestamp](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
and agent-browser's [stream input protocol](https://agent-browser.dev/streaming#input-injection).

For long-press and hold-to-confirm controls, use `press`. It approaches like
`click`, checks that no other element covers the target, then holds the primary
button for `--hold-ms` (default 1000):

```sh
node "$skill_dir/scripts/present.mjs" press --session "$session" \
  --selector '[data-testid="confirm"]' --hold-ms 1500
```

Choose a hold longer than the control's threshold. A press that lasts longer
than 370 ms switches the overlay to a held state: the cursor stays pressed and a
pulsing ring follows it until release, then the cursor rebounds. Short presses
keep the normal click effect.

Use `type` instead of `fill` for text that viewers should see being entered.
It clicks into the field, places the caret after existing text, and sends one
real keystroke every `--delay-ms` (default 150). `--clear` empties a selector
field first:

```sh
node "$skill_dir/scripts/present.mjs" type --session "$session" \
  --selector '[data-testid="search"]' --text 'kvmini status' --clear
```

The overlay shows each key in a keycap above the field's right edge and hides
it after 700 ms of inactivity. It shows nothing for password fields. ASCII
characters are real key presses; other text, such as CJK, is inserted without a
key event and is still shown. With a selector, `type` checks the final field
value and reports only the character count and timing, never the text. The
text still appears in the process arguments, so use throwaway credentials.
Keystrokes inside iframes are not shown.

Canvas and WebGL apps (Godot, Unity, video players) expose no DOM target. Use
coordinate mode instead, in the same top-document viewport space the overlay
draws in:

```sh
node "$skill_dir/scripts/present.mjs" click --session "$session" --x 480 --y 320
```

Measure the canvas once with `getBoundingClientRect`, keep the CSS scale at 1
(or convert points to page pixels), and verify one click before recording the
rest. `move`, `hover`, `press`, and `type` also accept `--x/--y`.

`step --hold-ms` (default 1000) keeps a label on screen long enough to read; use
`--hold-ms 0` for rapid-fire labels.
Use normal agent-browser commands for assertions and other input.
The helper operates on top-document coordinates; return to the top frame before using it. Use an appropriate verified coordinate path for iframe targets rather than passing frame-local coordinates as top-level positions. Because the overlay listens for `mousemove`, `mousedown`, and `mouseup` on the top `window`, pointer events delivered directly into a cross-origin `<iframe>` do not update the custom cursor or draw click rings unless the top document mirrors them; prefer recording the application directly as the top document.

The overlay uses an expanding orange ring and cursor scaling `1 → 0.86 → 1.055 → 1` over 370 ms.
Translation and hotspot-centered scale use separate elements, so the effect stays aligned.
The ring expands and fades over 650 ms. The layer does not intercept input, alter layout, or enter accessibility snapshots.
Do not enable agent-browser's built-in `--cursor` at the same time. Disable captured OS cursor/click markers for external capture.
After full navigation, restore the label and pointer anchor.

## Record

The built-in page recorder is the default for browser recordings: it captures
the page itself, including the live overlay. It has fixed encoder quality in
agent-browser 0.38.2, so report that limit.

- **Electron on macOS Retina (inside an isolated `rc` Tart VM)**: `set viewport
  1280 800` does not override macOS Retina 2× backing scale in Electron CDP
  sessions, which can overload `Page.startScreencast` with 2× full-frame PNGs
  and drop over half of source frames. Launch Electron with
  `--force-device-scale-factor=1` when using the built-in CDP recorder, or
  capture the isolated Tart VM framebuffer (`tart-vnc-record.mjs`) when 2×
  Retina detail is required—never capture Electron on the user's personal host
  display.
- **External OS windows (Finder, Explorer, native dialogs)**: `agent-browser
  record start` only captures the browser/app viewport and drops spawned OS
  windows such as Finder (`shell.showItemInFolder`). Run these flows inside an
  isolated `rc` VM/container (`$rc-cross-os-lab`) and capture the clean VM
  display spanning both surfaces while keeping `agent-browser` + `present.mjs`
  on the app window.
- **Subtle color / 1 px UI polish with no motion**: `agent-browser` 1× MP4
  (`ultrafast` `yuv420p`) degrades fine chroma and tint contrast; prefer 2×
  Retina lossless comparison screenshots (or WebM / isolated-VM lossless
  capture) when demonstrating static color or border polish.
- **Headed CDP disconnects / stale daemons**: if headed Chrome drops CDP
  mid-take (`CDP connection closed`) under `agent-browser`, test with Chrome for
  Testing or switch to offline post-compositing (`render-recording.mjs`) with
  zero mid-take `eval` roundtrips. On 30 s `ETIMEDOUT`, check and clean up
  orphaned `agent-browser` daemon processes before retrying.

If a moving interval shows capture stutter and requires a native window/display
recorder, move the headed browser or Electron app into an isolated `rc`
VM/container rather than recording the user's personal host desktop. Keep
`agent-browser` as the input controller and retain the live overlay. Output FPS
and animation callback counts do not prove smooth captured motion. See
[Capture quality](capture-quality.md) for cadence checks and isolated capture
options.

```sh
agent-browser --session "$session" record start "$recording_dir/raw.mp4" --fps 60
t0=$(node -e 'process.stdout.write(String(Date.now()))')
# For post-composited --top-bar labels (recommended for PRs), emit step marks instead of in-page pills:
m1=$(node "$skill_dir/scripts/present.mjs" mark --text "1/2 · Open settings")
node "$skill_dir/scripts/present.mjs" click --session "$session" --selector '@e3'
m2=$(node "$skill_dir/scripts/present.mjs" mark --text "2/2 · Confirm updated state")
agent-browser --session "$session" --json record stop > "$recording_dir/receipt.json"

# Build steps-only events.json from t0 and render external top-bar labels directly into 60 fps PR MP4:
node -e 'const t0=+process.argv[1], marks=process.argv.slice(2).map(s=>JSON.parse(s));
  console.log(JSON.stringify({logical_scale:1, events:marks.map((m,i)=>({type:"step", t:i===0?0:Math.max(0,(m.at-t0)/1000), text:m.mark}))},null,2))' \
  "$t0" "$m1" "$m2" > "$recording_dir/events.json"
node "$skill_dir/scripts/render-recording.mjs" --normalize \
  --input "$recording_dir/raw.mp4" --timeline "$recording_dir/events.json" \
  --top-bar 72 --mp4 "$recording_dir/after.mp4" --overwrite
```

Retain the stop receipt, including `frames` and `capturedFrames`. Stop recording before closing the session.
A recorder stall was observed after full reload in version 0.38.2: use separate takes around full navigation when using that version, reanchor/relabel, and explain any cut.
Join takes without changing cadence. Do not omit failed assertions from the findings.
Run the single-pass check, then look at the intro, one click, and the end state
for label readability and ring alignment:

```sh
node "$skill_dir/scripts/verify.mjs" \
  --video "$recording_dir/take.webm" \
  --receipt "$recording_dir/receipt.json"
```

`verify.mjs` also checks for non-square `sample_aspect_ratio` (SAR) and
asymmetric full-height blank right margins (such as when a window minimum-width
constraint or mismatched `--window-size` causes narrow-viewport squeezing) and
emits actionable warnings when detected.

## Performance comparisons with Chrome DevTools

For frontend performance optimizations (CPU saturation, layout thrashing, style invalidation, heap churn), prefer recording the real browser **DevTools Performance Monitor** docked beside the page rather than building a custom in-page telemetry panel.

Because `agent-browser record start` uses `Page.startScreencast` and only captures the page viewport, DevTools itself requires a headed browser session plus VM/container display capture **inside an isolated `rc` workspace** (never on the user's personal host display; see [Capture quality](capture-quality.md)):

1. Create a temporary `--profile` directory with `Default/Preferences` setting `"translate": { "enabled": false }`, dark theme (`"uiTheme": "\"dark\""`), right dock (`"currentDockState": "\"right\""`), and enough split width for the charts (for example `540`–`560` px) while keeping the left page viewport wide enough for its target breakpoint (for example `>= 1040` px for desktop layouts).
2. Launch headed Chrome with `--args "--lang=en-US,--auto-open-devtools-for-tabs,--force-dark-mode,--disable-features=Translate"` so Chrome's translate popup does not cover the top indicators.
3. Connect to `agent-browser get cdp-url`:
   - Close any stray `chrome://newtab/` target and size the window with `Browser.setWindowBounds`.
   - Attach to the `devtools://` target to dismiss any language banner, move `performance.monitor` into the main panel (`UI.ViewManager.instance().showView("performance.monitor")` and `moveView("performance.monitor", "panel")`, then `closeDrawer()`), and check the relevant shadow-DOM indicator checkboxes (such as `CPU usage`, `JS heap size`, `DOM nodes`, `Layouts / sec`, and `Style recalcs / sec`).
4. Keep `present.mjs` on the application page itself (no iframe), let initial hydration settle for a few seconds so the Performance Monitor shows steady curves, then capture the Chrome window natively without the OS cursor.
5. Note metrics that Chrome DevTools Performance Monitor does not plot directly (such as `CSSTransition` / `transitionrun` rate) in accompanying CDP tables if relevant.

## Speed up a wait

Keep the wait inside the take, then speed up only that segment afterwards.
Show the speed tag live beside the step label while the wait runs, and use the
times that `present.mjs speed` prints as the segment, so the tag is visible
exactly while the video plays faster. End the wait on the real state rather
than a fixed sleep. Write `t0` with `process.stdout.write`; `console.log` colors
numbers when `FORCE_COLOR` is set, which breaks shell arithmetic:

```sh
at() { node -e 'let s = ""; process.stdin.on("data", d => s += d)
  .on("end", () => process.stdout.write(String(JSON.parse(s).at)))'; }
agent-browser --session "$session" record start "$recording_dir/take.mp4" --fps 60
t0=$(node -e 'process.stdout.write(String(Date.now()))')
# ... labeled actions; the last one starts the wait ...
node "$skill_dir/scripts/present.mjs" step --session "$session" --text '等待设备同步时间' --hold-ms 0
sleep 0.7 # let the click ring finish at real speed
w0=$(node "$skill_dir/scripts/present.mjs" speed --session "$session" --factor 4 | at)
# Poll the real state (device, DOM) until the result appears, with a timeout.
w1=$(node "$skill_dir/scripts/present.mjs" speed --session "$session" --clear | at)
# Hold the result on screen at real speed before stopping.
agent-browser --session "$session" --json record stop > "$recording_dir/receipt.json"
segment=$(awk -v a=$((w0 - t0)) -v b=$((w1 - t0)) 'BEGIN { printf "%.2f-%.2fx4", a / 1000, b / 1000 }')
node "$skill_dir/scripts/speed.mjs" --input "$recording_dir/take.mp4" \
  --output "$recording_dir/take-fast.mp4" --no-marker --segment "$segment"
```

The offsets can be off by a frame or two, because the recorder starts around
the time `record start` returns. Extract a frame just inside each boundary and
confirm that the tag is visible inside the segment and absent outside it, and
that no user action falls inside it; adjust the seconds by hand when needed.
Choose the factor so the wait plays in about 2–4 s. Report the script's
`disclosure` lines with the video.

Sources: [agent-browser recording](https://agent-browser.dev/recording), [commands](https://agent-browser.dev/commands), and [versioned encoder source](https://github.com/vercel-labs/agent-browser/blob/v0.38.2/cli/src/native/recording.rs).
