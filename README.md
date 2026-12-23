> **License change in 0.6.0:** AGPL-3.0-only with separate commercial licensing. Earlier MIT grants remain valid. [Details](LICENSING.md).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/literaf/dsh-plotfig/main/docs/images/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/literaf/dsh-plotfig/main/docs/images/logo-light.svg" alt="PlotFig" width="360">
  </picture>
</p>

# PlotFig (dsh-plotfig)

An AI illustration plugin for researchers using DeepSeek Harness. Choose an AI4Scholar drawing model for mechanism diagrams, method illustrations, graphical abstracts and presentation figures, then continue with layer editing, text changes and export. General image creation remains available. There are two kinds of canvas:

- **Conversation canvas**: one per conversation. Images generated in the conversation land on it, and it opens in the right Sidebar when a generation starts (Harness ≥ 0.2.2).
- **Standalone canvas**: created from the PlotFig panel with "新建画布". It belongs to no conversation.

## A canvas, with an assistant

Create a figure, then keep refining it in the same conversation. The assistant can create editable diagrams, change their text and colors, and undo its changes.

![PlotFig home with the creation composer and recent canvases showing scientific illustrations and diagrams](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/docs/images/workspace-gallery.png)

## Illustration examples

Four existing Seedream 5.5 concept illustrations from our style library.

| Ecology · natural illustration | Instruments · soft dimensional illustration |
|---|---|
| ![Mangrove intertidal cross-section](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/docs/images/example-ecology.webp) | ![Portable water-quality sensor concept](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/docs/images/example-device.webp) |
| Materials · 3D rendering | Science communication · ink and watercolor |
| ![Porous cellulose scaffold concept](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/docs/images/example-material.webp) | ![Solar greenhouse illustration](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/docs/images/example-greenhouse.webp) |

Illustrative samples; review scientific details before using them in research. [Image sources](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/assets/showcase-provenance.json).

## What it does

Choose the model next to the send button. New canvases default to **Seedream 5.5**. The GPT Image and Nano Banana families offer additional models and resolutions. The canvas remembers the selection for new images and reference edits. Regenerating an existing image uses its original model. Transparent output, specialized AI edits and layer splitting use Seedream.

| You say or do | The plugin |
|---|---|
| "Draw a rainforest layering cross-section, textbook style" | Generates onto this conversation's canvas and opens it on the right |
| "Make 4 figures for this paper in one flat style: workflow, model, setup, results" | Plans four prompts and generates them one by one; a failed item does not stop the rest |
| Select an image, click **重新生成** | Generates again with the same settings in the same place; older versions stay switchable |
| Turn on **透明背景** and describe a device | A transparent PNG of just the subject, ready for figure assembly |
| **加入参考** on two images, then "put the device from 图2 into 图1" | Sends both images to the model |
| **AI 处理 → 局部重绘**, box a region, "add a measuring cylinder" | Redraws only inside the box; every outside pixel is kept |
| **分图层** | Splits into movable transparent layers with editable OCR text |
| Export | PNG, SVG, PDF and layered PSD with editable text |

![Toolbar for a selected image: edit, regenerate, split layers, AI edits, add as reference](https://raw.githubusercontent.com/literaf/dsh-plotfig/main/docs/images/canvas-selected.jpg)

The layer service places transparent inputs on white paper for decomposition. Original images and returned foreground transparency are preserved.

Version 0.7.6 adds **Nano Banana 3** to the model picker: 1K, 2K or 4K, including the 1:4, 4:1, 1:8 and 8:1 ratios.

Version 0.7.5 retries temporary result-download failures without resubmitting paid generation, and distinguishes network failures from download failures. Persistent connection problems may still need support.

## Install

**0.7.13** When the gateway supports recovery, PlotFig checks the original Seedream generation or edit after a lost response. These checks are free and never resubmit the image. Keep PlotFig running during recovery. If the result remains unknown, give the task ID to support before starting another generation.

PlotFig shows credit balances to two decimal places in the workspace and conversation canvas. Click the balance to refresh it. **购买积分** opens the public pricing page so you can view plans before signing in. Account settings include redemption and the WeChat community. If credits run out, you can buy credits or redeem a code without automatically resubmitting the image request.

Below 10 credits, the header highlights the balance and offers both purchase and redemption. It refreshes the balance after new generated images and when you return from either header link.

If an accepted drawing request fails for insufficient credits, you can put the previous description back into an empty input. Review it and send it yourself when ready.

When a low-credit header reminder is visible or you click Buy or Redeem on it, the host reports a temporary notice ID, plugin source and event type to Ai4Scholar using the same authentication as a balance check. Ai4Scholar uses the account and event times to measure subsequent paid redemptions and credit use. Reminder records exclude credentials, balances, voucher codes and research content. Returning refreshes the balance without resubmitting a task. Analytics failures do not block the links.

Open DeepSeek Harness Desktop once to initialize the profile, then fully quit it. Install PlotFig from npm with this command.

```bash
dsh plugin --profile desktop add dsh-plotfig@0.7.13
```

Reopen Desktop, go to **Plugins → Installed plugins**, and enable **dsh-plotfig**. Open **PlotFig** from the sidebar.

Choose **检查更新** in the top-right corner of the PlotFig gallery to compare your installed version with the latest stable npm release. For an npm installation on a supported Harness host, choose **更新到 v…** to update in the dialog. It tells you if the host needs a restart. Older hosts offer a path to the plugin manager.

In PlotFig 0.3.0 through 0.7.12, choose **检查更新 → 更新到 v0.7.13**. With 0.2.1 or earlier, open **精选科研插件** and choose **更新到 v0.7.13** on the PlotFig card.

If the plugin cannot start or an older update dialog is clipped, update PlotFig from DSH’s plugin manager, then fully quit and reopen Desktop.

Existing canvases, images, layers and drawing preferences are preserved. Version 0.7.0 adds assistant conversations to the same local canvas data; no manual migration is needed. Matching TypeScript source and build files are included in the npm package; see [SOURCE.md](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/SOURCE.md).

Select **登录 Ai4Scholar** in PlotFig settings and authorize in your browser. PlotFig shares the host login with compatible versions of Ai4Scholar and Fulltext that support shared sign-in; each plugin can also be installed and signed in independently. Account switching and **退出所有插件** affect the shared login. **测试连接** checks credits and drawing availability for free. Existing `AI4SCHOLAR_API_KEY` credentials continue to work without signing in. The API Key form opens automatically for existing key users or when the account service is unavailable; signing in takes priority over the key.

Use `--profile web` for the web host. You can open, edit, and export saved canvases locally without a key.

## Generating

- On DSH hosts with a right-sidebar canvas, send `/plotfig` in the chat composer to open the current conversation’s canvas for free. Add a request, such as `/plotfig Draw a cross-section of a tropical rainforest`, to generate on that canvas. The original `/seedream <description>` command also works.
- In the PlotFig workspace, the home input starts a canvas conversation that continues in the right-side assistant. The size menu offers seven aspect ratios at 2K, or a 1K/1.5K/2K tier that lets the model choose the shape.
- Conversation canvases share the native DSH composer: examples, edits and references append to the same Session's draft without submitting it. Opening a conversation canvas from the gallery returns to its conversation with the canvas on the right.
- Each standalone canvas has a persistent **PlotFig assistant** conversation and draft. It uses the DSH model runtime and follows its default model, with an optional saved override. Its history is independent of the native DSH conversation. There is one composer, on the home page before entry and in the right dock afterwards.
- The workspace assistant can generate/reference-edit images, invoke image operations, create diagram templates, edit vector text and layer layouts, and prepare supported PNG/SVG/PDF/PSD downloads. It executes one explicit operation per turn. Layer splitting requires a confirmed quote; billable drawing requests are never retried automatically. Layer edits and undo check the current board version.
- Vision-capable assistant routes receive selected canvas images through DSH attachments; text-only routes receive structured canvas metadata. Closing the dock does not stop an accepted host task.
- The home page starts with the assistant input. A submission opens a new standalone canvas, preserving the conversation, references and selected drawing settings. Six tool shortcuts and up to eight recent canvases sit below it; **全部画布** opens the full gallery.
- Use the trash icon on a card in Recent or All Canvases to delete one canvas. For a batch, open **全部画布 → 管理画布**, select the canvases, click **删除所选**, and confirm the names.
- **重新生成** redoes a generated image with its original prompt, references, size and style, in the same place. Older versions are kept and switchable from the toolbar without a model call.
- In the native DSH conversation, the assistant uses `seedream_generate_batch` (2–10 items, one billed image each, run in order; failures are reported, not retried).
- **加入参考** adds up to four canvas images to the workspace assistant. The current image, board and layer selection also supplies context. Native DSH drawing tools retain their existing ten-reference limit.
- **透明背景** generates a PNG with a transparent background, for icons, devices and figure parts. A result without transparency is kept with a warning.
- Reference edits preserve the original and save a new image. Turn on transparency to request a transparent image.
- **风格** offers six appearance presets: flat, soft 2.5D, line art, naturalistic illustration, 3D rendering and ink with light washes. A preset is saved per canvas and adds appearance rules to later requests; choosing one makes no model call. **跟随描述** or `style: "auto"` leaves the prompt unchanged. Presets do not certify scientific accuracy or journal requirements.
- Import a PNG or JPEG up to 30 MB, 16000 px per side and 32 million pixels. Importing makes no model call; PNG bytes and alpha are kept.
- In a standalone canvas, click **上传图片 / Upload image** beside the prompt to add a local PNG or JPEG directly as a canvas image and reference. The upload stays local and does not submit the prompt; write a description and send when you are ready.
- **模板** opens six local templates for model architectures, cycles and timelines, each with three palettes. Templates need no key. Previously saved flowcharts can still be opened, edited and exported from the gallery.

## Editing images (AI 处理)

Each operation saves its result as a new canvas image; the original stays intact. Requests are billed per output image and never retried automatically. Results that fail a check are marked for review and are not applied to a layer automatically.

- **去背景**: transparent cutout of the main subject; detached titles and panels are removed unless requested.
- **消除**: brush or rectangle masks with subtract, undo and redo. Every RGBA byte outside the mask is restored from the original; edges blend inward over 0–64 px (`feather`).
- **局部重绘** (inpaint): box 1–16 regions and describe what to draw. Regions are sent as `<bbox>` tags and every pixel outside them is restored. The whole box is redrawn; drawing that crosses a box edge is cut off on restore and flagged.
- **扩图**: one side per pass, using a cropped edge reference and conservative alignment; the original rectangle is restored byte for byte. Several sides run in sequence (left, right, top, bottom), one billed image per side; if a later pass fails, completed passes are kept. Seams, mismatched edges, wrong aspect ratios, unfilled pixels and frame lines drawn beside the seam are flagged.
- **变清晰** (enhance): upscale and sharpen up to the ~4.62 MP model limit. The model can rewrite small text, so the result is compared with the source and changed areas are refilled from the upscaled original; those areas are slightly softer. Every enhanced result is marked for review.

`seedream_edit` exposes the same operations to the conversation agent. A repeated request id returns the saved result instead of billing again.

## Layers and text

- **分图层** splits an image into a locked background and transparent layers (2–100 outputs including the background, default 30). You can box regions to separate; they are added to the prompt as `<bbox>` tags. `seedream_decompose` offers the same operation.
- Layers are edited on the main canvas: click, Shift/Cmd/Ctrl multi-select, marquee, drag, resize, rotate, merge and arrange. **详细编辑** adds text, shapes, alignment, stacking and OCR editing. **加文字 / 图形** creates an artboard without splitting. Edits autosave and support undo/redo.
- OCR text layers convert to locally editable rich text per line and style run. PlotFig maps all 228 supported OCR fonts to display fallbacks and PostScript names for PSD export.

## Export

- **画板 PNG** / **选中内容 PNG**, with transparency and off-artboard content.
- **SVG** for text-and-shape artboards without images or OCR.
- **PDF**: one lossless page at the artboard size (72 ppi), transparency as a soft mask. Text is not selectable.
- **分层 PSD**: named layers, order, opacity, hidden/locked state and a composite preview; added and OCR text stay editable. **PSD（文字转图片）** keeps text as pixels. Fonts are not embedded.

All exports are local and make no model calls.

## Billing and data

AI4Scholar bills ordinary generation per image and reserves the quoted maximum for a split. The final cost is 2 credits for the input plus 3 per delivered image up to 2.61 MP or 6 above it. The background counts as an output and OCR is included. Unused credits are returned, with a full refund on failure. Reopening a canvas retrieves existing split tasks by ID. Stopping a wait does not cancel a submitted request, and the result still appears on the canvas. Images are downloaded at once to `$DSH_HOME/seedream/canvases/<canvas id>/` (owner-only files). The Seedream “AI 生成” watermark is off by default. You can enable it in Settings.

## Limitations

- 500 objects per artboard, 32 million pixels per PNG export; undo history lasts for the current run.
- AI results depend on the model. Pixel protection is exact; picture quality is not guaranteed. Expanding blank areas beside diagrams and tables is unreliable, cutouts lose glass-like translucency, combining several references can drop text labels, naturalistic and 3D presets look similar, and images in one batch are generated independently, so their look can differ even with the same style.
- PSD files have been checked in Photopea and Adobe Illustrator 2025, not in Photoshop. Fonts missing on the target machine are substituted.
- Seedream generation, editing, layer splitting and credit settlement have been verified with the live AI4Scholar service. For the eight other models, release checks covered request parameters and simulated responses. [Full Chinese guide and shortcuts](https://github.com/literaf/dsh-plotfig/blob/main/README_CN.md)

## License

Starting with **0.6.0**, this plugin's AI4Scholar-authored code uses [AGPL-3.0-only](LICENSE). **Commercial use is allowed under AGPL**; a separate written [commercial license](COMMERCIAL-LICENSE.md) is available for other terms covering rights AI4Scholar owns.

Earlier releases through **0.5.1** keep their original MIT grants. Third-party licenses remain applicable. See [licensing details](LICENSING.md), [third-party notices](THIRD_PARTY_NOTICES.md) and [corresponding source](https://cdn.jsdelivr.net/npm/dsh-plotfig@0.7.13/SOURCE.md).
