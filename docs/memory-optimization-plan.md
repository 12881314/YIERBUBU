# YIERBUBU 内存优化与 100% 去 WebP 改造计划

> 本文件用于跨会话持久化记录内存飙升根因、全量去 WebP（改纯 Canvas 2D 程序绘制）进度清单与后端/离屏优化项，方便任意新会话快速接手推进。

## 一、内存从 ~2 MB 飙升至 100+ MB 的核心原因

1. **精灵图集顶层全量加载且永不释放（最大元凶，初始解码合计 ~197.49 MB RGBA）**
   - 项目早期几乎全为 Canvas 2D 纯矢量绘制；后续新增动作陆续引入了 11 张 WebP 图集。
   - 压缩文件虽然仅 ~4.5 MB，但浏览器在 `drawImage` 解码后按 `宽 × 高 × 4 字节` 展开为未压缩 RGBA 位图并上传 GPU 纹理。
   - 所有模块均在顶层以 `const img = new Image(); img.src = ...` 永久持有，运行过程中每触发一个动作就多驻留几十 MB，永不回收。
2. **隐藏常驻的 `pet-menu` WebView2 窗口（约多占 20–40 MB）**
   - `src-tauri/src/desktop.rs` 在启动时即预创建隐藏的 `pet-menu` `WebviewWindow`，关闭/失焦时仅 `hide()` 而不销毁。
   - 在 Windows 上，一个额外的隐藏 WebView2 窗口也会常驻完整的渲染文档、JS 堆与合成层。
3. **多处常驻离屏 `<canvas>` 从不回收（约 6–14 MB）**
   - `src/exit.ts`（`640×560` 模块级离屏 canvas）、`src/stretch.ts`（`600×500` `willReadFrequently` CPU 离屏 canvas + 每过渡帧 `getImageData`/`createImageData` 内存抖动）、`src/cheekPinch.ts`（4 个模块级离屏 canvas：`tileLayer`/`layerA`/`layerB`/`blendLayer`）、`src/makeup.ts`（`blendLayer`）。
4. **部分图集超采样过剩**
   - 桌宠主窗口默认逻辑尺寸仅 `336×280`（最大 150% 缩放 `504×420`，DPR 上限 2），但 `exit-frames`（`3840×3920`）、`makeup-frames`（`3940×3700`）、`pinch-frames`（3× `4320×1440`）、`whistle-notes`（`1904×1980`）均远超实际绘制分辨率。

---

## 二、核心目标与路线：坚持 100% 去 WebP

用户已确定采用 **100% 去 WebP 方案**：逐步将全部 8 组仍依赖 `.webp` 图集的动画/组件改为 **纯 Canvas 2D 程序绘制**，彻底消除 `src/assets/*.webp` 与图集解码内存（同时清除冗余离屏 `<canvas>`），并在每一步提供静态关键帧对比与动态效果验收。

### 阶段 A：全量去 WebP 进度清单（共 8 组，初始合计 197.49 MB RGBA）

| 序号 | 状态 | 动画 / 组件 | 对应源码 | 原图集与尺寸 | 释放 RGBA 内存 | 备注 |
| :---: | :---: | --- | --- | --- | ---: | --- |
| 1 | ✅ 已完成 | **吹口哨** | `src/whistle.ts`<br>`src/main.ts` | `whistle-expression.webp` (`308×384`)<br>`whistle-notes.webp` (`1904×1980`) | **14.83 MB** | 纯矢量眼/眨眼、`ε` 嘟嘴、5 轨道金色音符+尾迹；已删除 2 张 WebP |
| 2 | ✅ 已完成 | **转椅 + 坐姿身体零件** | `src/swivelChair.ts`<br>`src/chairLimbs.ts`<br>`src/main.ts` | `swivel-chair-667.webp` (`460×410`)<br>`swivel-chair-667-pink.webp` (`460×410`)<br>`seated-667.webp` (`1720×480`) | **4.59 MB** | 已删除 3 张 WebP；日常打字/待机常驻图集内存归零 |
| 3 | ✅ 已完成 | **捏脸交互** | `src/cheekPinch.ts`<br>`src/main.ts` | `pinch-frames.webp` (`4320×1440`) | **23.73 MB**<br>(+~10 MB 离屏) | 已删除 1 张 WebP 及 4 个离屏 canvas；改用基于 `bearScene` 基准轮廓的 De Casteljau 连续贝塞尔软弹形变 + 胖熊手爪，实现 360° 随鼠揉脸、躯干稳坐转椅、全角色黑边 100% 闭合无缺口 |
| 4 | ⬜ 待开始 | **伸懒腰** | `src/stretch.ts`<br>`src/stretchMotion.ts` | `stretch-frames.webp` (`1440×2400`) | **13.18 MB**<br>(+1.2 MB 离屏) | 纯矢量伸展动作，可同步移除 `transitionLayer` 与 `getImageData` 逐像素拉伸 |
| 5 | ✅ 已完成 | **摸鱼** | `src/fishing.ts`<br>`src/main.ts` | `fishing-frames.webp` (`1200×1920`) | **8.79 MB** | 已删除 1 张 WebP；全 10 帧像素级对齐右手抚摸/关节小尖、双脚/小鱼/眨眼，以及带暗底白边双帧抖动的童趣手写「摸鱼中…」 |
| 6 | ⬜ 待开始 | **角色交接切换** | `src/characterSwitch.ts` | `character-switch.webp` (`1920×2640`) | **19.34 MB** | 跳跃进场、双人击掌交接、离场走路、接班上椅全套纯矢量动画 |
| 7 | ⬜ 待开始 | **一二补妆** | `src/makeup.ts`<br>`src/makeupMotion.ts` | `makeup-frames.webp` (`3940×3700`) | **55.61 MB**<br>(+0.6 MB 离屏) | 纯矢量重构掏镜子/粉扑/口红/补妆与收起动作，移除 `blendLayer` |
| 8 | ⬜ 待开始 | **蹬桌下班退场** | `src/exit.ts` | `exit-frames.webp` (`3840×3920`) | **57.42 MB**<br>(+1.4 MB 离屏) | 「下班」字样与被蹬飞键盘已是纯矢量，需将角色+转椅蹬远旋转退场改为纯矢量，移除 `spriteFrame` |

> **当前已释放**：51.94 MB / 197.49 MB（已完成 4/8 组，删除 7/11 张 WebP，并额外消除 `cheekPinch.ts` 4 个常驻离屏 canvas ~10 MB；日常打字、默认待机、吹口哨、转椅坐姿、摸鱼与完整捏脸交互均已实现 0 WebP）。

---

### 阶段 B：后端 WebView2 与运行时内存优化（待去 WebP 后或穿插推进）

- [ ] **消除常驻隐藏的 `pet-menu` WebView2 窗口（预计直降 20–40 MB）**
  - 方案 A（推荐）：在 `src-tauri/src/desktop.rs` 改用 Tauri 原生弹窗菜单 `window.popup_menu(&menu)`，直接复用托盘菜单的 `MenuBuilder` 与 `MenuAction`，移除 `pet-menu.html` 窗口。
  - 方案 B：若保留自定义样式，改为右键时按需创建、关闭后直接 `destroy()` 而非 `hide()`。
- [ ] **全面核查并释放所有残留离屏 `<canvas>`**
  - 若某些过渡仍需临时离屏 canvas，在动画结束后主动执行 `canvas.width = 0; canvas.height = 0` 并置空引用。
- [ ] **Windows 托盘隐藏态内存修剪（可选）**
  - 托盘点击「隐藏桌宠」时，停止前端动画并评估调用 WebView2 `TrySuspend` 压低后台工作集。

---

## 三、已完成纯矢量模块（无需改动）

- 日常打字 / 鼠标 / 揉头 / 冒汗：`src/bearScene.ts`、`src/keyboard.ts`、`src/mouse.ts`
- 入场「从键盘后粗现」：`src/entrance.ts`
- 玩手机 / 喝热茶 / 喝珍珠奶茶 / 打瞌睡：`src/idleActions.ts`
- 布布抠鼻屎：`src/nosePick.ts`
- 吹口哨：`src/whistle.ts`（2026-12-06 完成改造，提交 `e1cac60`）
- 转椅 + 坐姿身体零件：`src/swivelChair.ts`、`src/chairLimbs.ts`（2026-12-06 完成改造，提交 `e1cac60`）
- 摸鱼：`src/fishing.ts`（2026-12-07 完成改造与全流程像素级验收，提交 `e1cac60`）
- 捏脸交互：`src/cheekPinch.ts`（2026-12-07 完成纯程序化连续贝塞尔形变改造、消除全部 4 个离屏 canvas 及黑边缺口，并通过 8 方向/3× 放大/360° 随鼠动态验收）

---

## 四、开发与验收约定

1. **构建注意**：若本机正在运行 `dist/YIERBUBU/yierbubu.exe`，不要强杀用户进程；`npm run build` 清空 `dist/` 会报 `EPERM`，统一使用 `npx tsc --noEmit; npx vite build --emptyOutDir false` 验证构建。
2. **验收标准**：每完成一组去 WebP 改造，需提供：
   - 新旧静态关键帧同框对比图 + **50%/50% 叠图校验**（关键细节补 2×–6× 邻近插值放大图）；
   - **完整动作生命周期动态预览**（含进入 → 循环 → 退出，2×2 新旧同屏 `.webp`），以及暗底色检视白边可读性；
   - 验收通过后须做代码审查，清理迭代中间态冗余参数/注释并确认像素级无回归再提交。
3. **本文件同步维护**：每完成一项改造后，及时更新上方进度表状态、累计释放内存数值与对应 commit。

---

## 五、纯矢量像素级还原经验与踩坑指南（实战沉淀）

### 1. 轮廓测量与迭代工作流（拒绝肉眼盲猜）
- **先测后画（像素描边中心法）**：用 `ffmpeg -i orig.webp -f rawvideo -pix_fmt rgba -` 配合 Node 脚本提取原图原始 RGBA，按行列扫描内部填充色与紧邻深棕描边像素，取 `strokeCenter = (inkStart + inkEnd) / 2`（常见线宽 `4.1–4.4px`，半线宽约 `2.1–2.2px`）直接反推贝塞尔锚点与控制点，通常一轮即可达到 <1px 误差。
- **善用双角色互补测轮廓**：
  - 测**外轮廓**（如脚丫、耳朵、头型）优先扫**布布**帧——布布没有大块深棕脚垫/黑耳干扰，毛色与描边边界一目了然；
  - 测**一二深棕色块**（脚垫、黑耳）再对同帧一二与布布毛色内部做交集对比，精准得出圆弧分界线。
- **先查帧间差异，再决定复用策略**：做多帧动作前先跑脚本算帧间像素 diff 矩阵、眼部像素高度与部件包围盒。例如摸鱼 20 帧实测头/身/鱼/脚基本静止，仅右手 10 帧循环、`f=11..13` 眨眼、文字奇偶 2 帧抖动。
- **先锁定核心交接单帧，再铺开全循环**：先把最具代表性的交接帧（如摸鱼 `f=8`）单帧打磨到 50%/50% 叠图完全满意后锁定不动，其余帧直接复用基底并逐帧对齐变化部位，避免牵一发而动全身。
- **镜像坐标系注意**：如 `fishing.ts` 经 `scale(-1.68, 1.68)` 水平镜像绘制，原图 `x` 越大对应画面越靠**左**，`x` 越小对应画面越靠**右**；修改「画面左右手/脚」前务必先确认坐标系方向。

### 2. Canvas 2D 矢量绘图核心技巧与避坑
- **`Path2D` 镂空裁剪连线坑**：向同一个 `Path2D` 连续调用两次 `.ellipse()` 会在两椭圆间自动拉出一条隐形线段（曾导致布布头顶描边被误切）；正确做法是为每个洞单独 `new Path2D()`，再用 `clip.addPath(hole)` 合并，配合 `'evenodd'` 裁切。
- **布布内耳与头线内缘齐平**：先画耳廓外圈与浅棕毛边、铺头底色，再画深棕内耳（`#553029`），最后用向内缩进半线宽（`scale(0.972)`）的头顶毛色覆平内耳底缘，并只在双耳开口处对 `headStrokePath` 留白，即可精准还原「缺口 + 与头线内侧齐平」的原图质感。
- **谨慎使用整体粗描边合并（Union Stroke）**：在 `chairLimbs.ts` 抬脚场景曾尝试用 `lineWidth = 19` 的底层联合描边来消重叠线，结果抹断了抬起脚丫的完整轮廓并使外形发胖；应保持各部件独立 `fill + stroke`，仅对局部交界做外科手术式微调。
- **交界关节尖与无缝衔接**：
  - **脚与桌边线**：描边末端须精准落在桌边线中心（需要露小尖时再顺势穿过约 `1.5px`），且脚部 `fill` 严禁越过描边盖住桌边线，否则会在交界处切出断点；
  - **手臂关节小尖与填充收口**：抬爪帧让手臂起点顺势微探出脸颊线 `~2.2px` 形成圆润关节尖；前伸帧同步顺延脸颊下边线至滑动后的肩点 `p0x`，并在肩折下方加极细短折痕；同时抬高非交接帧的 `pawFill` 收口高度，防止白色填充误切下方鱼尾描边；
  - **专属帧细节局部淡入**：仅属于交接帧 `f=8` 的脸颊下方细圆弧（`cheekUnderArcPath`）按距 `f=8` 的帧距平滑淡出，防止在抬爪/前伸帧留出悬空毛刺。
- **童趣手写字、暗背景白边与手绘抖动（Comic Boil）**：
  - 用轻微歪斜的二次贝塞尔与微鼓外框替代笔直矩形，保留童趣手写感；
  - 底层先以 `#ffffff` 宽圆角描边（`lineWidth` 约本体 `2.5×`，`lineCap/lineJoin = 'round'`）打底，再绘深棕正文，确保深色桌面下依然醒目；
  - 准备奇偶两套有细微单笔偏移与弧度差异的路径随帧切换，比整体刚性平移更贴近原版手绘抖动效果。
- **渲染热路径零冗余分配**：静态形状全部预建为模块级 `Path2D`；每帧插值变化的动态曲线（如抚摸右手）使用共享 `trace*` 辅助函数直接 `ctx.beginPath()` 绘制，避免每帧重复 `new Path2D()` 造成 GC 压力。

### 3. 本地自动化预览与验证环境避坑（Windows / PowerShell 5.1）
- **Headless Edge 静/动态渲染标准管线**：
  - 不要连 Vite dev server（HMR WebSocket 会让无头浏览器一直挂起）；
  - 不要在启动 `http.createServer` 的同一 Node 进程内调用同步 `execFileSync('msedge.exe', ...)`（会阻塞事件循环导致静态请求死锁）；
  - 正确流程：用 Vite `build()` 将对照页面打包到临时目录 → 本地静态 HTTP 服务接收页面 `POST` 的 `/upload` PNG 帧与 `/done` 信号 → **异步 `execFile`** 启动 `msedge.exe --headless=new --disable-gpu --no-first-run --disable-extensions --user-data-dir=<temp>` → `Promise.race` 加超时保护并在 `finally` 中 `edgeProc.kill()` → 用 `ffmpeg -vcodec libwebp` 合成循环动态预览图。
- **暗底色检验白边与轮廓**：对照卡片与动图底色可选用中深灰（如 `#5a6370`），一次同时校验白色一二毛边、浅色零件与手写字外圈白边。
- **工具链约定**：本机 Python 未装 Pillow，像素分析与图像拼接统一用 `ffmpeg` + Node（独立 `.mjs` 脚本，避免 PowerShell 5.1 内联 `node -e` 被反引号/引号规则破坏）；原图删除前先备份至会话 `scratch/` 目录方便反复叠图校验。
