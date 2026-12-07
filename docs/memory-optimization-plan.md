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
| 3 | ⬜ 待开始 | **捏脸交互** | `src/cheekPinch.ts` | `pinch-frames.webp` (`4320×1440`) | **23.73 MB**<br>(+~10 MB 离屏) | 改为连续脸颊贝塞尔拉扯形变 + 手爪，可同步移除 4 个离屏 canvas |
| 4 | ⬜ 待开始 | **伸懒腰** | `src/stretch.ts`<br>`src/stretchMotion.ts` | `stretch-frames.webp` (`1440×2400`) | **13.18 MB**<br>(+1.2 MB 离屏) | 纯矢量伸展动作，可同步移除 `transitionLayer` 与 `getImageData` 逐像素拉伸 |
| 5 | ✅ 已完成 | **摸鱼** | `src/fishing.ts`<br>`src/main.ts` | `fishing-frames.webp` (`1200×1920`) | **8.79 MB** | 已删除 1 张 WebP；全 10 帧像素级对齐右手抚摸/关节小尖、双脚/小鱼/眨眼，以及带暗底白边双帧抖动的童趣手写「摸鱼中…」 |
| 6 | ⬜ 待开始 | **角色交接切换** | `src/characterSwitch.ts` | `character-switch.webp` (`1920×2640`) | **19.34 MB** | 跳跃进场、双人击掌交接、离场走路、接班上椅全套纯矢量动画 |
| 7 | ⬜ 待开始 | **一二补妆** | `src/makeup.ts`<br>`src/makeupMotion.ts` | `makeup-frames.webp` (`3940×3700`) | **55.61 MB**<br>(+0.6 MB 离屏) | 纯矢量重构掏镜子/粉扑/口红/补妆与收起动作，移除 `blendLayer` |
| 8 | ⬜ 待开始 | **蹬桌下班退场** | `src/exit.ts` | `exit-frames.webp` (`3840×3920`) | **57.42 MB**<br>(+1.4 MB 离屏) | 「下班」字样与被蹬飞键盘已是纯矢量，需将角色+转椅蹬远旋转退场改为纯矢量，移除 `spriteFrame` |

> **当前已释放**：28.21 MB / 197.49 MB（已完成 3/8 组，删除 6/11 张 WebP；日常打字、默认待机、吹口哨、转椅坐姿与完整摸鱼动作均已实现 0 WebP）。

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
- 吹口哨：`src/whistle.ts`（2026-12-06 完成改造）
- 转椅 + 坐姿身体零件：`src/swivelChair.ts`、`src/chairLimbs.ts`（2026-12-06 完成改造）
- 摸鱼：`src/fishing.ts`（2026-12-07 完成改造与全流程像素级验收）

---

## 四、开发与验收约定

1. **构建注意**：若本机正在运行 `dist/YIERBUBU/yierbubu.exe`，`npm run build` 清空 `dist/` 会报 `EPERM`，可用 `npx tsc --noEmit && npx vite build --emptyOutDir false` 验证构建。
2. **验收标准**：每完成一组去 WebP 改造，需提供：
   - 新旧静态关键帧同框对比图；
   - 动态效果预览（动图 `.webp` / `.gif`）供用户肉眼验收后再推进下一组。
3. **本文件同步维护**：每完成一项改造后，及时更新上方进度表状态与累计释放内存数值。
