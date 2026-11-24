# PlotFig（dsh-plotfig）验收记录

2026-11-20 之前的记录里插件名为 dsh-seedream。

按时间记录每轮开发的验证方式和结果。区分真实付费接口测试与模拟测试；“无自动重试”指每张付费图片只提交一次。这个文件只保存在本地仓库里，不进入 npm 发布包。新的验收记录追加到末尾。

## 中文记录

图层编辑使用已缓存的真实分层素材验证；文字和 PSD 使用 Seedream 5.5 的公开 OCR 示例验证。自动测试和界面流程使用模拟返回值。2026-11-14 另完成首轮 3 张、修正候选 4 张真实付费图片测试，无自动重试：风机去背景效果改善；消除过渡复用已付费结果在本地检查；复杂雨林说明图的扩图效果仍未通过。PSD 已在 Photopea 验证改字、保存和重开；本机没有 Photoshop，另用 Adobe Illustrator 2025 导入验证（见下方 2026-11-19 记录），尚未在 Photoshop 中验收。

最新扩图验证（2026-11-14/15）：新增 3 张真实付费候选，无自动重试。两种整图方案未通过；雨林向左 256 像素的局部参考方案通过整体及三处边缘放大检查，原图 1664×2496 区域改变像素为 0。此前桌面消除复测另用 1 张真实图片，成功保存中英文标题、PNG 和可编辑 PSD。

最新分层验收（2026-11-18）：一次开启 OCR、最多 16 张的真实请求返回 13 张图片，其中 7 个图层有可用 OCR，全部下载并保留原图，无自动重试。使用本机宿主页面验证了全部 7 层文字转换、中英文改字、原图对照与恢复、撤销重做、图层移动与顺序调整、刷新重开，以及 PNG 和两种 PSD 导出。独立 PSD 解析保留了 13 个顶层对象和 13 条可编辑文字记录。模型给出的遮挡顺序需要手动调整，大号装饰标题没有返回 OCR，仍保留为图片层。另对已有 5 组真实素材、125 个图层做了本地回放，不能算作新的 API 测试。新 PSD 已做独立重合成检查；当日 Photopea 连接不可用，尚未用外部编辑器复验这批新文件，之前的 Photopea 结果也不能代表 Photoshop 兼容性。

科研工具与风格入口验证（2026-11-18）：通过自动测试、模拟生图请求和隔离的真实宿主界面检查了风格持久化、参数传递、PNG/JPEG 导入、操作确认、原生草稿追加和窄窗口布局。这轮新增界面没有产生付费生图；不能据此视为六种风格或草图生成效果的实测。

本地图形模板验收（2026-11-18）：在未配置绘图 Key 的隔离宿主中创建并导出全部 8 个模板，检查中英文改字、拖动后连线更新、撤销重做、自动保存与刷新重开，付费接口调用为 0。138 项测试通过，明暗主题及 320／420／768 像素窗口通过界面检查。SVG 按浏览器重渲染对照 PNG；两份 PSD 通过独立解析和图层重合成验证，分别保留 9 和 7 条可编辑文字记录。尚未在 Photoshop 中验收这批模板。

收尾验收（2026-11-19）：共 4 张真实付费图片，无自动重试。雨林图同时向右、上、下各扩 256 像素，链式 3 步生成 1920×3008，原图 1664×2496 区域改变像素为 0，未触发需检查提示；整体与五处接缝放大检查未见矩形接缝，新增区域延续了树冠、天空和蕨类。雨林图缩小到 640×960 后变清晰得到 1755×2634：树叶、枝干和大标题明显比双三次放大清楚，但小字有改写（canopy→canegy、exposed→expased、eagles→cagles、wide-ranging→with-ranging），因此加入了改动还原：同一张结果经本地处理后约 13% 的区域用原图放大还原，上述四个词全部恢复正确，代价是这些区域比其他区域略模糊。PDF 用 poppler（pdfinfo、pdfimages）和 macOS Quartz 打开，页面 1664×2496 pt，内嵌图像与原图逐像素一致，透明蒙版生效。Photoshop 兼容性：本机未安装 Photoshop；已有两份导出 PSD 用 Adobe Illustrator 2025 导入，13 和 9 条文字均识别为可编辑文字对象，字体名正确；psd-tools 1.27 独立重合成与内嵌预览平均差 0.02。PSD 未嵌入字体，Barlow、Cal Sans 等本机未装的字体在 Photoshop 中会被替换。

发布前检查（2026-11-19，提交 `2278669` 的干净克隆）：Node 22.23.5 与 24.5.0 下类型检查、构建和 162 项测试通过；`prepublishOnly` 通过；当前 Harness 0.2.2-rc.5 的原生页面兼容测试 2 项通过。发布包 1.8 MB，只含 `lib`、`assets` 与说明文件，未发现测试素材、本机路径或凭据。尚未发布到 npm。

扩图与去背景补充测试（2026-11-19）：6 类图共 15 张真实付费图片，无自动重试。扩图 6 例 10 步，原图区域改变像素均为 0：风机向上、血脑屏障图向下、荧光细胞向左、线稿移液器左右两侧都自然衔接；光学平台四侧扩展中右、上、下三侧通过，左侧一步模型在原图外约 6 像素处画出色块分界，当时未被检出，现已加入平行直线检测，回放全部 14 个已保存的真实扩图步骤，只标出这一步。YOLO 流程图向右扩展时模型画了一张与原图无关的港口照片，被正确标记「需检查」；说明图、表格类图片的空白延伸仍不可靠。去背景 5 例（光学平台、核壳颗粒、肺泡剖面、荧光细胞、线稿移液器）主体完整、背景去净；玻璃、半透明外壳几乎被输出为不透明，透明质感没有保留。

新能力实测（2026-11-19）：共 8 张真实付费图片，无自动重试。透明背景生图 2 张（等轴测磁力搅拌器、线稿显微镜图标），主体外 70% 和 90% 的像素完全透明，边缘干净。局部重绘 2 张：光学平台空白处按描述画出带刻度的量筒，风格一致；风机图右上角画出三只海鸥。两例框外改变像素均为 0。注意框选范围会被完整重绘，海鸥一例的框覆盖了功率曲线图，曲线上因此画了鸟，框选时应避开不想改动的内容。分图层框选 1 例：框住左侧叶片区域、最多 6 张，返回底图和 3 个图层（风向箭头、叶片局部、组件卡片），都落在或贴近框选范围；只测了这一例，没有做不框选的对照。

多参考图与连续编辑实测（2026-11-19）：共 2 张真实付费图片，无自动重试。两张参考图（光学平台、透明背景生成的磁力搅拌器）合成一次：搅拌器按要求放到平台左下角、和量筒并排，平台、标注和原有器件保持不变，但“Lens”标注在结果里缺失，所以合成后需要核对文字。在已重绘的平台图上把量筒液体改成淡绿色（不透明输出）：液体按要求变色，其余内容一致。回看上一轮局部重绘，量筒的阴影超出框线后被还原截断，原有检查没有发现，现已加入框外改动检测；回放两例，只标出这一例。

## English records

Validation includes synthetic pixel tests, mocked UI requests, cached decomposition assets and the public Seedream 5.5 OCR sample. Real API checks on 2026-11-14 used three initial images and four further candidate images, without automatic retries: the turbine cutout improved; the erase transition was checked by locally recomposing the cached result; the complex rainforest infographic still did not pass visual outpainting review. PSD text editing, saving and reopening were checked in Photopea; Photoshop itself has not been tested. See [README_CN.md](README_CN.md) for the full guide and shortcuts.

The 2026-11-14/15 outpainting follow-up used three additional real outputs with no automatic retries: both full-image variants failed visual review; the single-sided rainforest left expansion passed whole-image and three magnified boundary inspections, with zero changed original pixels. Other sides have synthetic pixel and simulated interaction checks only. A preceding desktop erase check used one further real output and saved a mixed Chinese/English title, PNG and editable PSD.

On 2026-11-18, one real decomposition request with OCR enabled and a 16-image limit returned 13 images, including seven usable OCR layers. All files and the original were retained, with no automatic retries. The installed-host browser flow verified all seven conversions, Chinese/English edits, original comparison/restoration, undo/redo, layer movement and stacking, full-page reload, and PNG plus both PSD export modes. Independent PSD parsing retained all 13 top-level objects and 13 editable text records. Model stacking required a manual correction, and large decorative titles remained raster layers without OCR. Five earlier real examples (125 layers) also passed local response/asset replay; this was not a new API test. The new PSD files were independently recomposited, but Photopea was unreachable for a fresh external-editor check; the prior Photopea result does not certify these new files or Photoshop compatibility.

The scientific toolbox/style iteration on 2026-11-18 was checked with automated tests, mocked generation requests and an isolated real-host browser: style persistence and request forwarding, local import, confirmation steps, native draft appending and narrow layouts. It added no billed model calls; generation quality for the six styles and sketch entry point has not yet been individually validated.

Local diagram validation (2026-11-18): eight templates created and exported in an isolated native host without a drawing API key, with no paid calls. Checked mixed-language node edits, dragging and connection updates, undo/redo, persistence and reload, light/dark themes, and 320/420/768 px widths. All 138 tests passed. Browser-rerendered SVGs were compared with PNGs; two PSDs passed independent parsing and layer recomposition with 9 and 7 editable text records. These templates have not been tested in Photoshop.

Finishing acceptance (2026-11-19): four real paid images, no automatic retries. A chained right/top/bottom expansion of the rainforest image (256 px each, three passes) produced 1920×3008 with zero changed pixels in the original area and no visible rectangular seams in five magnified checks. Enhancing a 640×960 copy produced 1755×2634; foliage and headings were sharper than bicubic, but four small words were rewritten; drift restoration refilled about 13% of the image from the source, which corrected all four at the cost of local softness. PDFs open in poppler and macOS Quartz with the embedded image pixel-identical to the source. Photoshop is not installed on the test machine; two exported PSDs imported into Adobe Illustrator 2025 with all 13 and 9 text records as editable text, and psd-tools re-compositing matched the embedded preview. Fonts are not embedded.

Release checks (2026-11-19, clean clone of `2278669`): typecheck, build and 162 tests pass on Node 22.23.5 and 24.5.0; `prepublishOnly` passes; the native page compatibility test passes against Harness 0.2.2-rc.5. The 1.8 MB package contains only `lib`, `assets` and documentation, with no fixtures, local paths or credentials. Not yet published to npm.

Expansion and cutout batch (2026-11-19): 15 real paid images across six figure types, no automatic retries. Six expansions (ten passes) kept zero changed original pixels. Turbine top, blood-brain-barrier bottom, fluorescent cell left and line-icon pipette left/right joined cleanly; the optical bench passed on three of four sides, but its left pass drew a panel edge about 6 px outside the original that went undetected, so a parallel-line check was added; replayed over all 14 saved real passes, it flags only that pass. Extending the YOLO diagram to the right produced an unrelated harbour photo, which was correctly flagged for review: blank areas beside diagrams and tables remain unreliable. Five cutouts kept complete subjects with clean backgrounds, but glass and translucent shells came back nearly opaque.

New capabilities (2026-11-19): the composer has a **透明背景** toggle for native transparent PNG generation; 拆分图层 lets you box regions, sent as normalized `<bbox>` tags; All 228 supported OCR fonts have category fallbacks for display and PostScript names for PSD export. Real tests used 8 paid images, no automatic retries: two transparent generations were 70% and 90% fully transparent with clean edges; two inpaints drew the requested object with zero pixels changed outside the boxes (the whole box is redrawn, so boxes should avoid content to keep); one boxed decomposition returned three layers, all within or touching the box, with no unboxed control run.

Multi-reference and repeated-edit checks (2026-11-19): two real paid images, no automatic retries. Combining two references placed the stirrer beside the cylinder as asked and kept the bench intact, but dropped the "Lens" label, so check text after combining. An opaque repeat edit recoloured the cylinder liquid and left the rest unchanged. Reviewing the earlier inpaint, the cylinder shadow crossed the box and was cut off on restore without a warning; an outside-change check now flags it, and replaying both saved inpaints flags only that one.

发布前检查（2026-11-19，`0.1.0-beta.1`，提交 `c3a4728` 的干净克隆）：Node 22.23.5 与 24.5.0 下 `prepublishOnly`（清理、类型检查、构建、163 项测试）通过；Harness 0.2.2-rc.5 原生页面兼容测试 2 项通过；隔离宿主界面检查（透明背景开关、分图层框选、局部重绘标签）通过，付费调用 0。发布包 `dsh-seedream-0.1.0-beta.1.tgz` 1.8 MB、96 个文件，只含 `lib`、`assets`、`cordis.patch.yml` 与说明文件，未发现本机路径或凭据。尚未发布到 npm。

重新生成、批量生成与测试连接实测（2026-11-20）：共 3 张真实付费图片，无自动重试。测试连接用真实 Key 返回“连接正常”，未生成图片；伪造 Key 返回 401 AuthenticationError。批量生成两项（有丝分裂中期、后期，扁平风格，1K）都成功，报告“成功 2 / 共 2”。对中期图重新生成一次：新图在原位置，记录为同一组版本，旧图隐藏但保留，提示词使用用户原文。发现：同一批次即使指定同一风格，两张图的配色、外形和线条仍明显不同，批量生成不能保证风格统一；后期图中染色体仍画成 X 形，科学上不准确，属于模型内容问题。界面截图在隔离宿主中拍摄，付费调用 0。

发布前检查（2026-11-20，提交 `f6d8898` 的干净克隆）：Node 22.23.5 与 24.5.0 下 `prepublishOnly`（171 项测试）通过；Harness 0.2.2-rc.5 原生页面兼容测试 2 项通过。发布包 2.2 MB、99 个文件（新增 3 张 README 截图，约 490 KB），未发现本机路径或凭据。尚未发布到 npm。

改名为 dsh-plotfig 后的发布前检查（2026-11-20，提交 `9a4602c` 的干净克隆）：Node 22.23.5 与 24.5.0 下 `prepublishOnly`（171 项测试）通过；Harness 0.2.2-rc.5 原生页面兼容测试 2 项通过。发布包 `dsh-plotfig-0.1.0-beta.1.tgz` 2.2 MB、99 个文件，未发现本机路径或凭据。隔离宿主中侧边栏、面板标题和设置页显示 PlotFig，已有 9 个画布都能打开，付费调用 0。桌面端先移除 `dsh-seedream` 再安装 `dsh-plotfig`：99 个文件与安装包一致，`$DSH_HOME/seedream` 下 9 个画布、43 个文件改名前后一致，其他插件版本不变。尚未发布到 npm。

换图标后的发布前检查（2026-11-20，提交 `20aa386` 的干净克隆）：Node 22.23.5 与 24.5.0 下 `prepublishOnly`（171 项测试）通过；原生页面兼容测试 2 项通过。发布包 2.2M、101 个文件，未发现本机路径或凭据。新图标在隔离宿主侧边栏的浅色、深色主题下都能看清，README 顶部的 logo 有浅色、深色两个版本。尚未发布到 npm。

图标改为原 logo 的 P（无背景方块）后的发布前检查（2026-11-20，提交 `77ac7b7` 的干净克隆）：Node 22 与 24 下 `prepublishOnly`（171 项测试）通过；原生页面兼容测试 2 项通过。发布包 2.2M、102 个文件，未发现本机路径或凭据。隔离宿主侧边栏浅色、深色主题下图标都清楚。尚未发布到 npm。

深色主题改用青柠色后的发布前检查（2026-11-20，提交 `2c2766c` 的干净克隆）：Node 22 与 24 下 `prepublishOnly`（171 项测试）通过；原生页面兼容测试 2 项通过。发布包 2.2M、102 个文件，未发现本机路径或凭据。隔离宿主侧边栏叶子颜色实测：浅色 rgb(185,98,63)，深色 rgb(167,231,70)。README logo 和插件列表图标在浏览器浅色、深色模式下分别显示焦橙版、青柠版。尚未发布到 npm。

2026-11-21 首次安装实测。将本地 `dsh-plotfig@0.1.0-beta.1` 装入全新配置的 DSH Desktop `0.2.2-rc.5`，核对安装包内全部 104 个文件。通过原生插件管理页启用后，侧栏可打开 PlotFig。只设置其他服务的模拟凭据时，绘图请求提示配置 AI4Scholar Key。设置页拒绝格式不符的输入，可保存和移除测试 Key。使用随机生成的测试 Key 点击「测试连接」，AI4Scholar 的免费余额接口返回密钥无效。无 Key 时可创建「实验流程」模板，保存 12 个图层并读取 SVG 预览。完全退出并重启 DSH 后，从图库重新打开了同一画板。本轮付费请求为 0，实际模型出图与付费分层仍待联调。

2026-11-21 生产联调。AI4Scholar Web 提交 `76e13fa0` 上线后，在已经运行的 DSH Desktop `0.2.2-rc.5` 中，通过插件管理器载入 `dsh-plotfig@0.1.0-beta.1` 本地包，设置页成功复用共享凭据。用 Seedream 5.5 生成钴蓝色显微镜 PNG，实际尺寸为 2304 × 1728，完全透明像素占 79.2%。在同一画布引用原图，将底座和旋钮改为橙色，选择 1.5K 后得到 1792 × 1344 PNG，完全透明像素占 79.2%。两张图片各扣 6 积分，账户余额减少 12 积分。重开画布后两张图片均可见。线上分层报价返回套餐未开放，桌面提交按钮禁用，本轮分层调用为 0。

2026-11-21 分层按量计费上线验收。生产 Web 提交 `87bec385` 与本机 DSH 安装包 `7aa7af7` 配合使用。默认 30 张报价最高预留 182 积分。实际仅提交一单，将同一张透明显微镜原图的上限设为 4 张，预留 26 积分。画板保存了底图（2304 × 1728）及底座（1411 × 775）、载物台（1311 × 800）、镜筒（1268 × 1359）三个独立部件。按 PNG 像素复算为输入 2 + 底图 6 + 三个部件 9，共 17 积分。生产收据退回 9 积分，调用日志记录实收 17 积分，桌面版余额净减少 17 积分。重开画布后图层和账单均可见。这张样图的底图空白区域呈黑色，未达到测试提示中的白底要求。

## 2026-11-21 网页分层与 PlotFig 0.1.0-beta.2

ai4scholar.net 已部署 `98418d0a`。在网站验收账号的项目画布中，新建绘图，粘贴同一张蓝色显微镜，提交一单真实 Seedream 分层。网页粘贴后的输入为 1440 × 1080，左上角透明。底图的四角采样均为不透明纯白。底座、载物台、镜筒分别为一张带透明通道的 PNG，三张的左上角 alpha 均为 0。

四张交付图片都在 261 万像素以内。原价预留 50 积分，实收 14（输入 2 加四张各 3），退回 36。生产收据、调用记录和测试账号余额一致。隐藏镜筒后等到云端保存完成，刷新并重新打开图层面板，四层、隐藏状态和账单均保留。恢复镜筒可见性后已再次保存。

在隔离环境下用桌面原始 2304 × 1728 PNG 检查模型输入。3,154,027 个全透明像素在送出副本中均呈纯白，透明边缘按 alpha 合成。59 项本地计费检查覆盖了会员折扣、免费额度、混合钱包、并发重放和失败退款。

本地安装包 `dsh-plotfig-0.1.0-beta.2.tgz` 来自源码提交 `4466ec9`。Node 22.23.5 和 24.5.0 分别通过 175 项测试，含原生页面检查。包内 104 个文件逐一核对通过，解包后的服务端入口可加载。SHA-256 为 `2365029ef15f1a6def4ea412859632301a235b4c1269480b070ea39eab63844c`。

## 2026-11-21 npm 正式版 0.1.0

源码提交 `8b2f2bf` 在 Node 22.23.5 和 24.5.0 下分别通过 175 项测试，包含宿主原生页面检查。与已验收的 beta.2 逐文件对照，安装包中只有版本信息、中英文安装说明和更新日志有改动。

官方 npm 注册表和 npmmirror 的 `latest` 均指向 `dsh-plotfig@0.1.0`，两者的 SHA-512 与本地发布包一致。匿名从官方源下载的 2,256,075 字节与发布包逐字节一致。SHA-256 为 `26d5f3cf29900da8dd0e80c18c79e4a16168f37e32f97c42c636143cbecaaa3d`。

在新初始化的 DeepSeek Harness Desktop `0.2.2-rc.5` 配置中运行 `dsh plugin --profile desktop add dsh-plotfig`，默认安装了正式版。磁盘上的 104 个包文件与公开安装包逐一相符。pnpm 提示宿主 peer 依赖，实际启用后服务报告版本 `0.1.0`。通过桌面界面创建「实验流程」画板并读回 12 个图层。

## 2026-11-21 npm 正式版 0.1.1

设置页和中英文 README 的「获取 API Key」链接带有 `src=dsh_plotfig`，分别定位到中文或英文指南的密钥申请小节。用未登录的浏览器访问线上指南，两种语言的访问和页面浏览请求都携带 `traffic_source=dsh_plotfig`。从指南点进开放平台后，登录页仍可从本地存储读出来源。验收时在浏览器内拦截了统计请求。

发布提交 `ec8c00d` 在 Node 22.23.5 和 24.5.0 下各通过 175 项测试。npm 官方源和 npmmirror 的 `latest` 均为 `0.1.1`，从两处下载的安装包与本地发布包逐字节一致。SHA-256 为 `f8c8d334a711fc29350bc2ca16d9d378ed3869a299fff15b2185076a5d65a625`。

在 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置里，从官方源将 `0.1.0` 升级到 `0.1.1`，启动并打开 PlotFig 设置页，核对了实际显示的链接。另用全新配置和空缓存从镜像执行 `dsh plugin --profile desktop add dsh-plotfig`，默认安装了 `0.1.1`。两次安装均逐一核对了全部 104 个文件。

## 2026-11-22 科研插图入口本地验证

DeepSeek Harness Desktop `0.2.2-rc.5` 中，npm 正式版 `0.1.1` 的独立画布关闭科研工具菜单后，焦点回到了工具按钮。修复提交 `36f913a` 装入隔离的桌面配置后，首页和独立画布均显示输入提示，点击「科研插图」后可直接在原草稿末尾继续输入。按 Esc 关闭菜单时，焦点回到原按钮。对话右侧的 PlotFig 画布也通过了同样的输入检查，文字进入宿主原生对话草稿。

Node 22.23.5 和 24.5.0 各通过 178 项测试。桌面验证期间未提交模型请求。修复使用本地构建，npm 版本仍为 `0.1.1`。

## 2026-11-22 流程图模板入口本地验证

将提交 `627a2ef` 的本地包安装到 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置后，在首页、独立画布和对话画布分别打开「模板」。三个入口的「全部」均显示 6 个模板，默认选中「编码器与解码器」。「模型架构」「循环图」「时间线」各有 2 个模板。6 个模板均通过首页创建并保存。

从画布列表打开更新前保存的「实验流程」和「筛选与判断」，分别修改了一个节点的文字。两张画板导出的 SVG 都含修改后的文字，退出并重启桌面端后，重开两张画板仍能读到修改，图层数分别为 12 和 10。Node 22.23.5 和 24.5.0 下各通过 178 项测试，桌面实测期间模型请求为 0。

## 2026-11-22 首页检查更新

将提交 `d0fb4a9` 的本地包安装到 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置，核对了安装包中的 107 个文件。未配置绘图 Key 时，从首页点击「检查更新」向 npm 查询，已安装版本和最新正式版均为 `0.1.1`。关闭后焦点回到按钮，原有输入草稿保留。宽屏显示文字按钮，320 像素宽的面板显示同名图标按钮。

模拟注册表请求失败后，点击「重试」得到模拟的新版本，再点击「管理插件」，桌面端打开了原生的 `dsh-plotfig` 详情页。Node 22.23.5 和 24.5.0 各通过 187 项测试，覆盖版本比较、重试和忽略已关闭窗口的迟到响应。桌面验证期间模型请求为 0。

## 2026-11-22 绘图模型选择

将提交 `332212e` 的本地安装包导入 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置，逐一核对包内 110 个文件。首页初始选择 Seedream 5.5，左上角显示画布数量，输入框下方显示快捷键。依次切换 9 个模型均保留提示词。Nano Banana 2 Lite 的清晰度为 1K，GPT Image 2.6 Sunburst 可选 4K 和 16:9。在 320 像素宽的面板中仍可操作模型选择器和发送按钮。

桌面端拦截了两次模拟生图，分别核对 GPT Image 2.6 Sunburst 的首页提交和 Nano Banana 2.1 的独立画布提交。重启宿主后，首页默认 Seedream，重开的独立画布保留 Nano Banana 2.1，对话画布可选择 Nano Banana Pro。测试期间实际模型费用为零。

Node 22.23.5 和 24.5.0 各通过 204 项测试。将插件生成的 269 组模型、尺寸和比例参数交给 AI4Scholar 公开绘图接口的参数校验代码，全部通过。模拟提供商返回的 JPEG 和 WebP 均可保存为 PNG，另在桌面已安装的包中核对了 WebP 转换。

## 2026-11-22 绘图模型选择正式版

`0.2.0` 的 npm 正式包与本地发布包逐字节一致。DeepSeek Harness Desktop `0.2.2-rc.5` 的「精选科研插件」显示了正确版本，但从 `0.1.1` 点击更新时，pnpm 11 默认策略拒绝 sharp 的安装脚本，宿主回滚到 `0.1.1`。此前本地安装使用了 `--ignore-scripts`，未覆盖这个安装策略。

`0.2.1` 改用预编译的图片解码器。在保持宿主默认安装策略的隔离配置中，`dsh plugin --profile desktop add` 直接从 `0.1.1` 升级到 `0.2.1` 本地候选包，110 个安装文件全部与发布包一致。宿主启动后显示 9 个模型，默认 Seedream 5.5，并可切换至 Nano Banana Pro。WebP 测试样本转换为 PNG 后仍为 20 × 14 像素，半透明像素的 alpha 值为 128。Node 22.23.5 和 24.5.0 各通过 206 项测试，包含旧版与新版宿主页面检查。本轮未发生实际付费生图。

npm 和 npmmirror 的 `latest` 都已指向 `0.2.1`。从两个公开注册表下载的文件均与本地归档一致，SHA-256 为 `ed72ab9274f188c08174ca92bd4ff684218b841b71d777f6532127e2fcdf88f7`。dsh-research.com 中英文页面和对应的插件目录均显示 `0.2.1`。在启用了 `0.1.1` 的独立桌面配置中，从「精选科研插件」点击「更新到 v0.2.1」完成安装。重启后插件保持启用，首页可选 9 个模型，「检查更新」显示当前已是最新正式版。

使用空缓存和国内镜像测试命令行安装时，pnpm 11.28.5 未指定版本时选中了 `0.1.1`。指定 `dsh plugin --profile desktop add dsh-plotfig@0.2.1` 后成功升级，安装的 110 个文件与上述归档逐一相符，WebP 透明度检查通过。

## 2026-11-22 从 PlotFig 弹窗直接升级

在 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置中，将本地开发代码放入通过 npm 安装的 `0.1.1` 测试副本，保留原包名、版本和安装记录。首页「检查更新」从 npm 读到正式版 `0.2.1`。点击「更新到 v0.2.1」后，弹窗显示正在更新，DSH 随后重新加载了 PlotFig。升级后的 110 个文件与 npm 正式包逐一相符。重启后，「检查更新」显示两个版本均为 `0.2.1`，升级前保存的画布仍使用原先选择的模型。测试未调用生图接口。

Node 22.23.5 和 24.5.0 各通过 211 项测试。模拟宿主覆盖需要重启、恢复旧版、更新应答丢失后重新核对版本，以及当前宿主不支持直接升级时进入插件管理器的行为。

## 2026-11-22 PlotFig 0.3.0 正式发布

发布提交 `19cae72` 在 Node 22.23.5 和 24.5.0 下各通过 211 项测试。npm 和 npmmirror 的 `latest` 均为 `0.3.0`。从两个注册表的常规下载地址取得的安装包均与本地归档逐字节一致，SHA-256 为 `3ce8a6c25d836225ff4644c25c3ec8df991721821a338a05fba4597e206657af`。dsh-research.com 的中英文详情页均已显示 `0.3.0`，两个语言的「精选科研插件」目录均指向 `dsh-plotfig@0.3.0`。

在 DeepSeek Harness Desktop `0.2.2-rc.5` 的独立配置中，从 npm 正式版 `0.2.1` 在「精选科研插件」点击「更新到 v0.3.0」并确认安装。重启后插件保持启用，原画布保留 Nano Banana Pro。首页提供 9 个模型，默认 Seedream 5.5。「检查更新」显示已安装版本和最新正式版均为 `0.3.0`。随后在测试窗口模拟下一版的版本公告，正式包在同一弹窗显示了「更新到 v0.3.1」按钮。

另用空缓存和新建的桌面配置，通过国内镜像先安装 `dsh-plotfig@0.2.1`，再指定 `dsh-plotfig@0.3.0` 成功升级。安装的 111 个文件全部与正式包一致。将 20 × 14 像素的 WebP 转为 PNG 后，样本像素的 alpha 值仍为 128。

## 2026-11-22 PlotFig 0.3.1 正式发布

发布提交 `d85ab10` 在 Node 22.23.5 和 24.5.0 上各通过 211 项测试。npm 和 npmmirror 的 `latest` 均为 `0.3.1`，两个注册表的常规下载地址返回的安装包与本地归档逐字节一致，SHA-256 为 `ed4552e95bc6c13c157757d48f745e37ccfaca4c2591cce766d6474d6c12e32b`。dsh-research.com 的中英文详情页显示 `0.3.1`，对应的「精选科研插件」目录均指向 `dsh-plotfig@0.3.1`。

在 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置中，从 npm 正式版 `0.3.0` 的 PlotFig 首页点击「检查更新」和「更新到 v0.3.1」完成升级。重启后插件保持启用，11 个画布和已保存的 Nano Banana Pro 选择均可读取。首页标题显示单行 PlotFig，「全部画布」旁显示 11。重新检查更新时，已安装版本和最新正式版均为 `0.3.1`。另一份隔离配置通过国内镜像指定版本升级，安装的 111 个文件均与归档一致。

## 2026-11-23 设置页的 AI4Scholar 首页链接

在 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置中点击「前往 AI4Scholar 首页」，窗口请求的地址为 `https://ai4scholar.net/?src=dsh_plotfig`。中文 README 使用相同地址，英文 README 指向 `https://ai4scholar.net/en?src=dsh_plotfig`。独立浏览器访问两个地址均得到 HTTP 200，并显示对应语言的首页。两种语言的首页都保存了 PlotFig 来源，测试在浏览器内拦截了带有该来源的访问和页面浏览统计请求。211 项测试通过。

## 2026-11-23 PlotFig 0.3.2 正式发布

发布提交 `6aa7e60` 在 Node 22.23.5 和 24.5.0 上各通过 211 项测试。npm 与 npmmirror 的 `latest` 都为 `0.3.2`，两处下载的安装包与本地归档逐字节一致，SHA-256 为 `711fa3444c691158b73364f023cf33a6f7943f47903ccc2cc4a7e0ba376c20c4`。dsh-research.com 中英文详情页及「精选科研插件」两个语言版本的目录均指向 `dsh-plotfig@0.3.2`。

在 DeepSeek Harness Desktop `0.2.2-rc.5` 的隔离配置中，确认 npm 正式版 `0.3.1` 的「获取 API Key」指向 `/docs/integrations/open-api`。在 PlotFig 内点击「检查更新」和「更新到 v0.3.2」完成升级。重启后仍可读取 11 个画布和已保存的 Nano Banana Pro 选择，再次检查时本机版本与最新正式版均为 `0.3.2`。从升级后的设置页点击「前往 AI4Scholar 首页」，原生窗口请求 `https://ai4scholar.net/?src=dsh_plotfig`。浏览器实访中文链接和英文 README 链接，分别得到 HTTP 200 及对应语言的首页，访问和页面浏览均带有正确的来源。验收拦截了测试产生的统计请求。另一份隔离配置从国内镜像安装了正式版，111 个文件均与发布包一致。

## 2026-11-23 画布列表的单个和批量删除

本地候选构建通过类型检查、构建和 216 项自动测试。回归用例覆盖取消、部分成功、选中后在另一窗口修改、生成准备中与删除的竞争、待取回的分层结果，以及删除后在同一对话重新绘图。

在隔离的 DeepSeek Harness Desktop `0.2.2-rc.5` 中，从「最近画布」取消一次单个删除，再确认删除，列表数量和本机图片均已核对。从「全部画布」选择一个独立画布和一个对话画布，取消后原选择仍在，再次确认删除，重启宿主后仍为删除状态。未选画布的文件和原对话记录校验值一致。「全选」一次删除了 11 个测试画布，留下 1 个有待取回分层记录的画布。手动清除该测试记录后删除最后一个画布，界面显示空列表。

## 2026-11-23 PlotFig 0.4.0 正式发布

发布提交 `834c470` 在 Node 22.23.5 和 24.5.0 上各通过 216 项测试。npm 和 npmmirror 的普通安装元数据均将 `latest` 指向 `0.4.0`，公开下载的安装包与本地归档逐字节一致，SHA-256 为 `91087de98556dca443bdba1a6e65d41eaece3ba4df339d6d9296864496762529`。dsh-research.com 中英文详情页已显示新版画布管理说明，「精选科研插件」两个语言版本的安装目标均为 `dsh-plotfig@0.4.0`。

在隔离的 DeepSeek Harness Desktop `0.2.2-rc.5` 中，从官方 npm 版本 `0.3.2` 点「检查更新 → 更新到 v0.4.0」完成升级。重启后插件保持启用，11 个原有测试画布的 11 个文件与升级前逐字节相同，已保存的 Nano Banana Pro 选择也能读取。再次检查时已安装与最新正式版均显示 `0.4.0`。

使用正式安装包在测试画布上验证了单个删除、取消、勾选批量删除、全选、最后一个画布的空状态和重启后的结果。含待取回分层记录的画布被跳过，删除对话画布后原对话文件的校验值相同。另一份隔离配置通过国内镜像指定 `dsh-plotfig@0.4.0` 完成升级，安装的 112 个文件均与归档一致。在全新隔离配置中，通过同一镜像只输入包名，DSH 选择了 `0.1.1`。

## 2026-11-23 对话命令 /plotfig（本地）

在 DeepSeek Harness Desktop 0.2.2-rc.5 的独立配置中，公开版 0.4.0 的聊天框可以搜到旧命令 `/seedream`。装入本地构建后，从默认聊天框的命令菜单选择并发送 `/plotfig`，当前对话的右侧画布随即打开，模型请求数为零。发送 `/plotfig 画一张树木年轮剖面图` 后，会话日志显示一次命令和一条用户消息。本机模拟的 DeepSeek Messages 服务收到了描述和 PlotFig 工具说明，回复显示在同一对话。旧命令 `/seedream 帮助` 正常返回用法。本次验证没有调用付费绘图服务。Node 22.23.5 与 24.5.0 各通过 220 项测试。

## 2026-11-23 设置页的获取密钥按钮（本地）

在隔离的 DeepSeek Harness Desktop 0.2.2-rc.5 中验证了已配置和未配置两种状态。鼠标点击和键盘回车都向宿主请求打开 `https://ai4scholar.net/?src=dsh_plotfig`。280 像素宽的设置区无溢出，浅色和深色模式都能辨认获取密钥按钮。实测积分说明可展开，修改的尺寸和水印在返回设置后仍然生效，输入无效密钥可见错误提示。保存密钥、测试连接和移除密钥通过模拟凭据和接口验证。Node 22.23.5 与 24.5.0 各通过 221 项测试。

## 2026-11-23 Seedream 水印默认关闭（本地）

在 DeepSeek Harness Desktop 0.2.2-rc.5 的全新测试配置中，第一次打开绘图偏好时水印为关闭。手动开启后重启，开关仍为开启。再关闭并重启，开关仍为关闭。模拟生成请求覆盖全新配置、仅保存尺寸和已保存水印开关四种情况。Node 22.23.5 与 24.5.0 各通过 225 项测试，本次验证没有调用付费绘图服务。

## 2026-11-23 PlotFig 0.5.0 正式发布

发布提交 `bba3d74` 在 Node 22.23.5 和 24.5.0 下各通过 225 项测试。官方 npm 和 npmmirror 的 latest 均为 0.5.0，两处公开下载的安装包与本地归档逐字节一致，SHA-256 为 `ffb947733ce2b65480eacd1ab28d0e418e1ad0975814b58dcf93c3b12afc5a0f`。dsh-research.com 中英文详情页和「精选科研插件」两份目录已更新，安装目标均为 `dsh-plotfig@0.5.0`。

在隔离的 DeepSeek Harness Desktop 0.2.2-rc.5 中，从 0.4.0 的「检查更新」安装正式版并重启，11 个测试画布的 11 个文件逐字节一致，原有模型、尺寸和已开启的水印均保留。用全新配置实测水印默认关闭，切换两次，每次重启后都保留选择。设置页的「获取密钥」按钮指向 AI4Scholar 首页。在默认聊天框发送 `/plotfig` 能打开当前对话画布，模型请求为零。附带提示词的命令使用本地模拟服务验证，本次没有调用付费绘图接口。

从国内镜像指定 `dsh-plotfig@0.5.0` 后，安装的 112 个文件均与归档一致。在全新配置中仅输入包名时，本次 DSH 测试安装了 `0.1.1`。

## 2026-11-24 原生对话中的图片引用卡片（本地）

在隔离的 DeepSeek Harness Desktop 0.2.2-rc.5 中，从右侧画布点击「编辑」，左侧原生输入框上方显示缩略图、名称和移除按钮，输入框内显示简短引用标签；原有修改要求保留，`item:` 编号不出现在编辑区的可见文字中。重复点击不重复添加；移除卡片后原生撤销可恢复；刷新与切换会话后，引用和文字草稿一起恢复。浅色、深色及 960 像素窗口通过界面检查。

点击原生发送后，本地模拟模型服务收到了用户原文、正确的图片 ID 和编辑意图，引用卡片随成功发送清空。此次使用本地测试图和模拟模型，没有调用付费绘图接口；发送后的历史仍使用宿主对序列化文字的原生展示。自动测试另覆盖引用块、文件引用、命令和 emoji 前后的移除位置、忙碌阶段保护、旧宿主降级、服务注册与释放。类型检查、构建及 231 项测试通过。完整回归采用两个 worker；第一次与桌面检查并行运行时，原有图片扩展测试曾触发 5 秒超时，单独复测及最终完整回归均通过。

截图和原生流程记录：`../../artifacts/plotfig-native-references-20261124/`。本轮保留在 `Unreleased`，未发布新版本。

## 2026-11-24 PlotFig 0.6.1 发布前检查

本轮发布候选提交 在 Node 22.23.4 和 24.5.0 下各通过 `prepublishOnly`：类型检查、构建和 231 项测试通过，另有 1 项按环境跳过。当前公开 Harness `0.2.2-rc.5` 的原生页面兼容检查 2 项通过。上传图片、参考图卡片、PNG/JPEG 校验和 per-Session 导入由自动化及模拟请求覆盖；本轮没有调用付费绘图接口，也没有新增真实模型质量验收。

发布包 `dsh-plotfig-0.6.1.tgz` 共 141 个文件、2,266,335 字节，只包含 `package.json` 白名单中的运行时代码、图标、文档和许可证文件，未发现测试素材、本机路径或凭据。SHA-256：`add2f7daf8295aaef439b48a8dc207c787e1958deafdab58082e84b3d9c7df61`。npm 注册表在发布前已确认 `latest` 为 `0.6.0`，`0.6.1` 尚未占用。
