# Changelog

## Unreleased

## 0.7.14 — 2026-12-28

- Keep the shared account panel in a recovery state while Harness Desktop restarts, retrying the Host before showing a false signed-out state.

## 0.7.13 — 2026-12-23

- Recover Seedream generation and edit results after a lost response when the Ai4Scholar gateway supports lookup. PlotFig reads the original task with the submitting account, without sending another paid request. An unresolved task displays its ID for support.
- Tested recovery by disconnecting a local production build from the compiled plugin. The gateway used simulated billing and replayed a real two-reference image captured in a separate provider test.

## 0.7.12 — 2026-12-21

- Place new text in a nearby gap when the board center is occupied, without moving existing layers.
- Keep the assistant out of the way when opening canvases or templates in a narrow workspace. Keep the template action in view, link to sign-in from Home, and round the displayed font size.
- Verified template creation, local image import, editing, undo, redo and saving a PNG back to the canvas in Harness Desktop 0.3.0-rc.4. No paid generation or layer splitting was performed.

## 0.7.11 — 2026-12-15

- Show purchase and redemption links for insufficient credits reported after an assistant turn was accepted. Restore the previous prompt and available references on request, without sending or replacing newer drafts.
- Measure visible low-credit header reminders and their Buy and Redeem clicks. Return visits refresh the active balance without retrying tasks. Reporting failures do not block navigation.
- The official host sends only a random notice ID, plugin source and event type in the request body. The service identifies the account using the existing credit API credential. No balance, key, voucher or research data is stored in reminder events.
- Checked the plugin with local test accounts and real local balance and redemption services. The host transport and paid task responses were simulated. No live payments or paid API calls were made.

## 0.7.10 — 2026-12-15

- Show a low-credit reminder below 10 credits, with links to pricing and redemption. Refresh the active balance after new generated images and when returning from these header links. No automatic resubmission of paid work.
- Tested with simulated balances and local results. No paid tasks or purchases were submitted.

## 0.7.9 — 2026-12-15

- Show credit balances with two decimal places. Purchase links open the public pricing page and retain the plugin source. Redemption and billing are unchanged.
- Verified the balance display with simulated data and opened the public pricing page without signing in. No purchases or paid API calls were made.

## 0.7.8 — 2026-12-15

- Show available credits and a purchase shortcut in the header. Click the balance to refresh. Account settings include code redemption and the WeChat community.
- Offer purchase and redemption actions on insufficient credits. The workspace and conversation canvas use the active drawing credential. No paid drawing request is replayed.
- Tested the UI and balance routes with simulated service responses. No live purchases, group joins or paid API calls were made.

## 0.7.7 — 2026-12-14

- Fix a startup crash that hid PlotFig from the Harness 0.3 sidebar. The client now loads the React Konva renderer that matches the host's React 18 or 19 runtime. A regression test loads the packaged client with the React provided by Harness.
- Verified local image import, canvas rendering, text layers, PNG export and reopening in Harness Web 0.3.0-rc.1 and 0.3.0-rc.2. The previous 0.2.2-rc.5 UI tests still pass. No paid image generation or website sign-in was performed.

## 0.7.6 — 2026-12-10

- Add Nano Banana 3 (`banana3`, Google `gemini-nano-banana-3`) to the model picker and the conversation tools. It offers 1K/2K/4K and the extended 1:4, 4:1, 1:8 and 8:1 ratios; 512px is rejected before any request is sent. AI4Scholar charges 6 credits per image at every supported resolution, the same as Nano Banana 2.1.

- Validation: type-check, full build and 309 tests pass on Node 22.24 and Node 24.5 with the current published Harness UI runtime (0.2.2-rc.5), including native pages. The tests use a mocked gateway. AI4Scholar tested the model separately on 2026-12-09 with real paid requests through its provider channel; no paid request was made through PlotFig. Nano Banana 3's mask editing, transparent background, layered SVG and 8K upscaling are not exposed by AI4Scholar yet.

## 0.7.5 — 2026-12-08

- Retry transient result-download failures up to twice within a shared 60-second deadline, without resubmitting paid image generation. Partial downloads restart safely and storage requests carry no account credentials.
- Distinguish API connection/timeout failures from result-download failures; replace raw `fetch failed` and misleading HTTP 200 parse errors with actionable messages. An unconfirmed paid request is never retried automatically.

- Validation: type-check, full build and 306 passing tests (1 existing skip); injected connection loss, partial-body loss and storage 503 recover without another paid POST. No real paid generation was performed; the reported Bilibili incident remains unconfirmed.

## 0.7.4 — 2026-12-06

- Draw the sidebar icon at the size the DSH sidebar requests (16px, 18px when collapsed) instead of a fixed 20px, so it lines up with the Ai4Scholar and Fulltext icons.

- Validation: type-checking, the full build and all 299 tests, including native DSH UI bundles from the current published Harness mounted in jsdom. No paid generation was performed for this patch.

## 0.7.3 — 2026-11-29

- Fix startup on Harness hosts that guard the experimental `ctx.root` property. Resolve the shared account through the host's fiber ancestry so both existing API Keys and shared sign-in remain available.
- Keep API Key saving available through the host credentials service when PlotFig's local routes are unavailable. Show the key form for existing key users and account-service errors, and keep the local-service error visible after saving.
- Explain that a non-JSON HTTP 404 comes from the local plugin service, with guidance to check plugin enablement and restart Harness after an update. Existing API Keys still work without shared-login support.

- Validation: automated Node 22/24 regression checks, including guarded-root startup and native DSH UI bundles mounted in jsdom. No paid generation was performed for this patch; confirmation on the reporting user’s desktop remains pending.

## 0.7.2 — 2026-11-29

- Keep the update dialog centered over the full workspace instead of letting the blurred header constrain and clip it.

## 0.7.1 — 2026-11-29

- Keep the canvas assistant's drawing controls, model picker and send button on one row. Compact tool labels in narrow docks while retaining accessible names and hover hints.

## 0.7.0 — 2026-11-29

### Canvas assistant

- Continue the home-page conversation in the standalone canvas's right-hand assistant. It can generate and reference-edit images, create editable diagrams, modify text and layers with undo, and prepare PNG/SVG/PDF/PSD downloads. Native DSH conversation canvases keep their existing chat input.
- Preserve assistant history, execution status, drafts and drawing options per canvas. Selected images are passed through DSH attachments when the assistant model supports vision.
- Ask for confirmation before paid layer splitting, deduplicate repeated submissions, and save accepted tasks even after their view closes. Interrupted paid requests are never replayed automatically.
- Use custom editable boards for requested titles, node labels and step counts. Detect conflicts with unsaved manual edits before applying assistant changes.

### Account and interface

- Sign in through the Ai4Scholar website and share the host login with Ai4Scholar and Fulltext. Switching accounts, token renewal and signing out apply across the suite; API Keys remain available in advanced settings.
- Refresh tokens before long image uploads when their remaining lifetime cannot cover the request. Include the operating system in new device authorizations and omit placeholder hostnames such as `bogon` and `localhost`.
- Refine the settings page, bilingual plugin introduction and example gallery, using the supplied home-and-gallery screenshot as the lead image.
- Animate the assistant dock at a stable content width, preserve drafts and focus, respect reduced motion, and use an overlay in narrow workspaces. Automatically fitted canvases stay in view during sidebar resizing; manual pan and zoom are preserved.

### Compatibility and verification

- Preserve existing canvas IDs, images, versions, editable layers and drawing preferences. Assistant conversations are an additive local-data change; no manual migration is required.
- Correct the host SDK peer ranges so a clean install cannot select an old credentials module without grant-store support. Add clean-package startup and native image-decoder checks to CI with installation scripts disabled.
- Include matching TypeScript source and build files in the npm archive; see [SOURCE.md](SOURCE.md).
- Real macOS desktop acceptance covered the default assistant with Seedream generation, reference editing, confirmed layer splitting, local text edits with undo, restart persistence and PNG/SVG/PDF/PSD downloads. PDF rendering and SVG/PSD editable text structures were checked separately; Adobe Photoshop was not opened.
- Automated checks cover Node 22/24, current DSH native-page mounting, clean installation and upgrading saved 0.6.2 canvases. Other operating systems and drawing models were not newly live-tested for this release.

## 0.6.2 — 2026-11-25

- Recover layer-split submissions automatically when the acknowledgement times out, the connection drops or the upstream returns a server error. PlotFig polls the original task ID without resubmitting the billable request.
- Show immediate progress while a layer result is being retrieved, queue recovery behind an in-flight canvas poll, and keep the manual recovery action only for tasks that remain stopped.
- Give the layer submission acknowledgement a 90-second client window to leave network margin around the gateway's 75-second request window.

## 0.6.1 — 2026-11-24

- Show native conversation image references as thumbnail cards with the image name and a remove action. References survive drafts, undo and reload, and remain tied to the same Session when editing or quoting an image from the right canvas.
- Add a clear **上传图片 / Upload image** action to the standalone canvas composer. PNG and JPEG files up to 30 MB are stored locally without a model call, can be kept as a reference, and remain available for later editing or export.
- Keep the existing research-tool import flow and route both entry points through the same validated, per-Session image importer. Imported JPEGs are normalized to local PNGs; PNG bytes and alpha are preserved.

## 0.6.0 — 2026-11-23

### Licensing change

- Change the public license for AI4Scholar-authored code to **AGPL-3.0-only**, with separate written commercial licensing available through [literaf@proton.me](mailto:literaf@proton.me). Commercial use that complies with AGPL remains permitted.
- Preserve all existing MIT grants for **0.5.1 and earlier releases**. Third-party licenses and separately identified asset terms remain applicable.
- Include licensing guidance, the historical MIT notice, third-party notices and version-specific Corresponding Source instructions in the npm package.
- Use a new minor version to make this license transition explicit. Plugin features, API billing and runtime behavior are unchanged.
- Include the plugin-specific `src` attribution parameter in the package homepage URL.

## 0.5.1 (2026-11-23)

- Link the npm package to the public PlotFig source repository, issue tracker and AI4Scholar installation guide.
- Declare the existing screenshots in `screenshots.json` and add a raster storefront icon for plugin directories.
- Update the installation and upgrade instructions for this metadata release. Drawing and canvas behavior are unchanged.

## 0.5.0 (2026-11-23)

- Send `/plotfig` in the DSH chat composer to open the current conversation’s canvas, or follow it with a description to generate or edit an image. The existing `/seedream` drawing command is also available.
- Put a prominent Get Key button beside the API key field in Settings. The key status sits beside the field label, and credit details expand on demand.
- The Seedream “AI 生成” watermark now defaults to off. PlotFig keeps your saved watermark preference.

## 0.4.0 (2026-11-23)

- Delete a canvas from Recent or All Canvases. Use Manage Canvases in the full gallery to select several or all eligible canvases and confirm one batch deletion.
- The confirmation lists the selected canvases. Deleting removes their local images and layers while preserving the associated conversations. Canvases with running jobs or layer results awaiting retrieval are protected. If a canvas changes before confirmation, review the updated canvas before deleting it.

## 0.3.2 (2026-11-23)

- The AI4Scholar link in PlotFig settings opens the homepage. The Chinese and English guides link to the homepage in their respective languages.

## 0.3.1 (2026-11-22)

- Show the PlotFig logo and name on a single line in the home header. The total appears beside the link to all canvases.

## 0.3.0 (2026-11-22)

- Install a new stable PlotFig release directly from the gallery’s update dialog on supported Harness hosts. The dialog shows installation progress and whether a restart is needed.

## 0.2.1 (2026-11-22)

- Fix installation and upgrades through the default DeepSeek Harness plugin manager. PlotFig now uses a prebuilt image decoder for JPEG and WebP results so the manager can install it with its standard build-script policy.

## 0.2.0 (2026-11-22)

- Choose from the nine AI4Scholar canvas models in the composer, with Seedream 5.5 selected by default. Each canvas remembers its model across sessions, and regeneration uses the original image’s model. The gallery header now shows the canvas count and the idle composer footer shows the keyboard shortcuts. Canvases and images saved before this release use Seedream 5.5 by default.
- Add a manual PlotFig update check to the gallery header. It compares the installed version with the latest stable npm release and offers a shortcut to the host plugin manager when an update is available.
- Temporarily hide the flowchart category and its two templates from the template picker. All six model architecture, cycle and timeline templates remain available, and saved flowcharts can still be edited and exported.
- The scientific illustration shortcut focuses the prompt and shows how to generate. Closing the tools menu preserves focus in the canvas or conversation input.

## 0.1.1 (2026-11-21)

- The API key links in PlotFig settings and both READMEs open the setup instructions with the PlotFig referral source.

## 0.1.0 (2026-11-21)

First public npm release of PlotFig for DeepSeek Harness Desktop. Install with `dsh plugin --profile desktop add dsh-plotfig`.

- Generate and edit scientific illustrations with Seedream 5.5 using your AI4Scholar key, or start with one of eight local diagram templates.
- Split figures into movable layers and edit recognized text. The canvas shows the maximum credit reservation before a split and the actual charge after delivery.
- Export figures as PNG, SVG, PDF or layered PSD. The README describes the supported content and font behavior for each format.

## 0.1.0-beta.2 (2026-11-21)

Beta installation package for DeepSeek Harness Desktop. Transparent source images are composited onto white for the AI4Scholar layer request. The canvas keeps the source image and the foreground layers retain their alpha channels.

- Replace the plugin icon with the PlotFig mark cut from the original logo, without a background tile; the P follows the sidebar text color and the leaf is burnt orange on light themes and lime on dark ones. Add the PlotFig logo to the top of both READMEs: burnt orange in light mode, lime in dark mode.

- Rename the package to `dsh-plotfig` and the interface name to PlotFig. Tool names, the `/seedream` command, the data directory `$DSH_HOME/seedream` and saved canvases are unchanged; the old `dsh-seedream` package was never published.

- Add 重新生成: redo a generated image in place, keep older versions and switch between them without a model call.
- Add `seedream_generate_batch` for 2–10 planned images in one conversation request, run in order with per-item failure reporting and no retries.
- Show the maximum reservation before a split, then keep the final charge and returned credits with the editable board.
- Route generation, edits and quoted layer tasks through AI4Scholar using the shared `AI4SCHOLAR_API_KEY`. The free 测试连接 button checks the balance and Seedream availability.

## 0.1.0-beta.1 (2026-11-19)

Local prerelease build for installation testing.

- Let the canvas composer hold up to 10 references (加入参考), numbered 图1… with the main image first; repeated edits request opaque output for consistency.
- Flag inpaint results whose drawing crossed a box edge and was cut off on restore; ask the model to keep objects and shadows inside the boxes.
- Add a 透明背景 composer toggle and `transparent` tool option for native RGBA generation, with a warning when no transparency returns.
- Add 局部重绘 (inpaint): boxed regions sent as `<bbox>` tags with a required description; pixels outside are restored from the source.
- Let 拆分图层 box regions to separate, appended to the prompt as normalized `<bbox>` tags.
- Map all 228 supported OCR fonts, including Chinese names, to category-aware CSS stacks and PSD PostScript names.
- Flag expansion passes in which the model draws a straight line parallel to the seam, such as a panel edge, found in a real test that passed every other check.
- Run multi-sided expansion as chained single-sided passes, one billed image per side, saving completed passes when a later one fails. Original pixels stay byte-identical; real three-side test passed.
- Add 变清晰 (enhance): upscale to the ~4.62 MP model limit, keep source transparency, refill areas the model changed (such as rewritten words) from the upscaled source, and always hold results for review.
- Add single-page lossless PDF export from the editor menu and the artboard toolbar, with no new dependencies.
- Standardize six base appearance presets with explicit visual rules; add naturalistic illustration and keep the former journal preset as a backwards-compatible saved value, without silently remapping existing canvases. Keep subject, figure type, viewpoint, layout, palette and effects independent.
- Use cross-disciplinary representative references in the style picker and keep six saved microscope outputs as a separate controlled visual audit. Record provenance and limitations: views and proportions drift, naturalistic and 3D are still close, and cross-subject stability is unverified. The picker update makes no model calls; the audit retains its six real paid outputs with no automatic retries.

- Add eight original, local diagram templates in four categories with three palettes, available through a compact composer button. Keep browsing separate from explicit creation, and allow templates without a drawing API key.
- Support rounded nodes, diamond decisions, editable node labels and attached arrows. Recompute endpoints after edits; preserve connection-aware copy, detach, autosave and undo/redo. Include source-free artboards in recent/all-canvas lists and allow conflict recovery as a separate copy.
- Export vector/text artboards as SVG using canvas text wrapping; retain editable node labels in PSD groups. Existing raster/OCR artboards keep their export paths. New diagram primitives require this build or later.

- Limit the home gallery to eight recent canvases and add an All canvases entry with the total count. Open the complete gallery in its own view, preserve the home draft and return destination when browsing, and remove the catalog’s 200-item truncation.

- Refine the home and standalone prompt boxes with clearer text spacing, lightweight style/size controls, a fixed model label and hints below the field. Keep size menus within narrow input bounds and measure the growing composer so canvas image actions remain clear of it.

- Simplify the home page around a working prompt box, compact tool shortcuts and recent canvases. Show style previews only after opening the composer's style button; move the standalone canvas style control into its composer too. Submit once with the selected style/size, keep the draft on failure, and remove the duplicate new-canvas gallery tile. Verify theme/narrow layouts and generation handoff with a simulated local result, without model calls.

- Add a scientific-illustration home with six tool entry points, original same-theme style swatches and six persistent visual presets. Apply per-canvas styles to browser and native-tool generation, with an explicit `auto` override; retain ordinary standalone edit appearance.
- Import PNG/JPEG locally without a model call, preserving PNG bytes and alpha. Route tools to split/cutout confirmation, existing OCR text properties, or a reference/sketch draft. Keep native conversation drafts intact and avoid automatic submission on tool or style selection.
- Validate request forwarding, per-canvas isolation, file validation, persistence, confirmations, native drafts and narrow layouts with automated, mocked-request and isolated-host checks. No new paid outputs were used for this iteration; style and sketch output quality remain unvalidated.

- Keep saved canvases accessible for local layer editing and export without an API key. Show setup initially only when there are no saved canvases; model calls still require credentials. Add regression coverage and support the current host's minified slot declarations in native-page checks.
- Complete one live OCR decomposition acceptance on 2026-11-18: 13 paid outputs, seven usable OCR layers, no automatic retries. Validate conversion, mixed Chinese/English edits, restore/undo, movement/order, reload and PNG/PSD exports; independent PSD parsing retains 13 top-level objects and 13 text records. Decorative titles can remain raster-only and model stacking can need manual adjustment. Fresh external-editor validation remains unavailable; outpainting is deferred from the initial-release acceptance scope.

- Place detailed-editor tools in a slim vertical dock on the left, with menus opening to the right. Group undo/redo with bottom zoom controls and fit the artboard within the remaining space; keep narrow property panels clear of both control groups.

- Simplify the detailed layer editor to one compact header and a floating icon toolbar. Move shapes, secondary actions and decomposition notices into dismissible menus; preserve export, autosave and keyboard shortcuts. Collapse the property panel on narrow entry and keep it clear of the toolbar.

- Edit decomposed layers directly on the main canvas: click, Shift/Cmd/Ctrl multi-select, marquee-select, drag, resize/rotate, and merge from the floating selection toolbar. Transparent PNG regions pass clicks through to lower layers. Keep decomposition in place, with an optional layer list and an explicit detailed-editor entry; reuse local autosave, undo and source assets.

- Float canvas undo/redo and zoom controls in the upper-right corner, clear of the prompt and generate button. Keep selected-image actions below the controls, place notices with the bottom composer, and reclaim the bottom spacing in narrow and conversation canvases.

- Default expansion to one side with direction shortcuts. Single-sided requests use a cropped RGB edge reference, conservative geometry alignment and a narrow exterior transition, then copy every original RGBA byte back unchanged. Keep one paid output per submission and retain multi-sided API compatibility.
- Flag mismatched edge overlaps, distorted model aspect ratios and unfilled exterior pixels before applying results to layers. Never use a cosmetic seam score to certify a structurally mismatched result.
- Real follow-up: two full-image variants failed, while a 256 px left expansion of the rainforest sample passed visual review with zero original pixels changed. Three new paid outputs, no automatic retries. Other sides have synthetic and simulated UI coverage; broader live-image validation remains pending.

- Add background removal, brush/rectangle erase with subtraction and undo/redo, and four-sided outpainting to canvas images and editable image layers; expose the same operations through `seedream_edit`.
- Restore exact original RGBA pixels outside erase masks and inside the original outpainting rectangle. Preserve the placement of scaled/rotated layers, immutable originals, undoable replacement and late results; reuse completed request ids and never retry a billed request automatically.
- Export layered PSD with names, stacking order, opacity, hidden/locked state, off-artboard content, composite previews and optional native text/OCR runs. Keep a text-as-pixels mode for appearance compatibility; vector shapes export as individual pixel layers and native font layout is approximate.
- Refine cutout prompts and white-matte edge colors, add inward-only erase feathering (0–64 px), and use a single transparent guide for outpainting. Persist review warnings for changed expansion anchors and prevent automatic layer replacement for flagged results; original RGBA pixels remain exact. Complex infographic outpainting remains unreliable.
- Map common fonts to PostScript names and save explicit Latin/CJK font runs in PSD text. Fonts are not embedded; target software may substitute missing fonts.
- Test pixel preservation, alpha blending, validation, per-Session access, duplicate/failed/cancelled requests, result rescue and PSD binary roundtrips using synthetic pixels and mocked API responses. Real checks on 2026-11-14 used 3 initial images and 4 candidate images with no automatic retries. Cutout quality improved, cached erase output was locally recomposed, and the complex infographic expansion did not pass visual review. Photopea text editing/save/reopen was tested; Photoshop was not.

- Convert OCR-bearing text layers to locally editable rich text with per-line positioning and per-run font, color, weight, decoration, shadow and transparency controls.
- Preserve moved/scaled/rotated layer geometry, immutable original text PNGs, comparison/restoration, undo/redo and autosave; use the same text layout for the canvas, composites and PNG exports.
- Validate OCR coordinates, rich text and backup asset references per Session. Existing layers without usable OCR remain raster images; exact font matching is not guaranteed.

- Add Seedream layer decomposition with output limits, preserved bounding-box/OCR metadata, partial-download warnings, immutable original images and late-result persistence.
- Add editable artboards with independent movement outside the artboard, resize/rotation, text and shape overlays, multi-select, alignment, automatic arrangement, merging, stacking order, hide/lock and undo/redo.
- Autosave validated per-Session compositions with independent revisions; detect concurrent edits and recover local changes as a separate copy.
- Export artboard or selected content as PNG, preserve transparency, save composites to the canvas and reference them into the native conversation draft. Local editing does not invoke the model.
- Keep existing canvas data compatible. Artboards use the optional `compositions` field; layer assets are immutable and retained when an artboard is deleted. PDF export remains out of scope.
- Validate this iteration using cached real layer assets and simulated API responses; no new billable image-generation/decomposition requests.

- Use the native DSH conversation composer for conversation canvases. Examples, image edits and references prepare the same Session's draft without sending; standalone boards keep their direct-generation composer.
- Preserve structured draft references, quotes and attachments with the host's append API; protect drafts during all submission phases, including `sending`.
- Reopen gallery conversation canvases in their original native Session and reveal the right canvas only after that Session mounts. Background generations cannot open another conversation's canvas.
- Fall back to copying on older hosts without safe draft initialization; do not rewrite their structured drafts as plain text.

## 0.1.0

The first local build was tested with live Seedream requests and the Harness 0.2.2-rc web and desktop hosts.

- Tools `seedream_generate` (text-to-image and editing with up to 10 references: canvas items, https URLs, local paths) and `seedream_canvas` (list, no charge), plus the `/seedream` command.
- Conversation canvases: one per conversation, opened in the right Sidebar from the conversation header (Harness ≥ 0.2.2). The canvas opens on its own when the conversation starts a generation, and shows a timed placeholder until the image arrives.
- Standalone canvases: "新建画布" in the Seedream panel, saved on the first image.
- Canvas: dot-grid background, pan and zoom, drag to move with undo/redo, fit to window (⌘0), selection handles and hover outline. New results are zoomed into and selected.
- Prompt box: auto-growing, Enter to send, stop while waiting, and a size menu with seven 2K aspect ratios or 1K/1.5K/2K tiers.
- Image actions: edit in place with the source image shown as context, reference into the conversation draft, download, delete with inline confirmation.
- Seedream panel lists every canvas, with type, image count, recency and a running badge.
- Readable image titles from the first clause of the prompt.
- Added settings for the drawing API key, default image size, and watermark. The watermark defaults to on.
- Not included yet: layer decomposition, text and shape overlays, background removal, erase, outpainting, upscaling.
