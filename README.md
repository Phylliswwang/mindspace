# MindSpace

自由画布式思维导图与知识关系编辑桌面软件（Windows / macOS）。用可自由摆放、缩放的文字卡片与图片组织思路，用 16 种语义关系描述知识之间的联系，支持分组、框选、对齐参考线、撤销/重做、自动保存与崩溃恢复，并可把画布导出为 PNG 图片或 PDF 文档（自动分页 / 适应单页）。

- 版本：**1.0.0**
- 平台：Windows 10/11 x64（NSIS 安装包）；macOS（Apple Silicon arm64 / Intel x64，DMG 安装包，未签名测试版）
- 技术栈：Electron 45 + React 19 + TypeScript 5.9 + Vite 7 + @xyflow/react 12 + Zustand 5 + immer 11 + html-to-image + jsPDF，打包使用 electron-builder 26
- 项目文件：单文件 JSON（`.mindspace`），图片以 base64 Data URL 内嵌，不依赖外部图片路径；Windows 与 macOS 共用同一格式

---

## 1. 交付物

| 交付物 | 位置 |
| --- | --- |
| 完整源码 | 仓库根目录（`E:\mindspace`，含 `src/`、`electron/`、`scripts/`、`tests/`、配置文件） |
| Windows x64 安装包（原有） | `E:\mindspace\release\MindSpace-Setup-1.0.0-x64.exe` |
| 未打包的 Windows 目录（验证用） | `E:\mindspace\release\win-unpacked\MindSpace.exe` |
| macOS arm64 DMG | GitHub Release `v1.0.0` 附件 `MindSpace-1.0.0-arm64.dmg`（也可从 Actions Artifact `MindSpace-macOS-arm64` 获取，或在 Mac 本机执行 `npm run dist:mac:arm64` 生成到 `release/`） |
| macOS x64 DMG | GitHub Release `v1.0.0` 附件 `MindSpace-1.0.0-x64.dmg`（也可从 Actions Artifact `MindSpace-macOS-x64` 获取，或在 Mac 本机执行 `npm run dist:mac:x64` 生成到 `release/`） |
| E2E 自动化测试 | `E:\mindspace\tests\e2e\`（6 个套件，1385 条断言全部通过；在 Windows 本机执行） |

Windows 安装：双击 `MindSpace-Setup-1.0.0-x64.exe`，按向导选择安装目录（默认按用户安装，无需管理员权限；可勾选创建桌面与开始菜单快捷方式）。安装包未做代码签名，首次运行若出现 SmartScreen 提示，请选择“更多信息 → 仍要运行”。

macOS 安装：DMG 由 GitHub Actions 的 macOS Runner（或你自己的 Mac）生成，已作为附件发布到 GitHub Release `v1.0.0`，同时保留在 Actions Artifact 中；下载、架构选择与首次启动步骤见 [3.3 节](#33-github-actions-云端构建与下载-dmg无需-mac) 和 [3.4 节](#34-macos-安装与首次启动未签名测试版)。

---

## 2. 功能清单

### 2.1 界面布局

- **顶部工具栏**：Logo 与软件名、项目名、项目菜单（新建 / 打开 / 保存 / 另存为 / 最近项目 / 项目信息）、撤销 / 重做、缩放（缩小 / 比例显示 / 放大 / 适应全部内容 / 适应选中内容 / 重置为 100%）、导出 PNG、导出 PDF、保存状态提示。
- **左侧工具栏**：选择（V）、平移画布（H）、文本卡片（T）、插入图片（I）、连接线（C）、分组（G）。
- **无限画布**：自由缩放（5%–400%）与平移，点阵 / 网格 / 纯色三种背景。
- **右侧属性面板**（随选中对象切换）：画布设置、文本卡片、图片、分组、连接线、多选批量操作。
- **弹窗**：确认对话框（未保存更改 / 删除确认等三态按钮）、导出对话框、快捷键说明、Toast 消息提示。

### 2.2 文字卡片

- 7 种卡片类型预设：普通卡片、核心主题、子主题、问题、结论、重要信息、待办事项（切换类型会应用对应预设样式，之后可继续自由微调）。
- 标题 + 正文两段结构化内容；双击卡片内联编辑（标题、正文分别可编辑），`Ctrl+Enter` 或点击外部完成，`Esc` 取消；输入法组字期间不触发快捷键。
- 样式属性：背景色、文字色、字号（8–96，常用预设 12–48）、加粗、斜体、对齐（左 / 中 / 右）、边框色、边框宽度（0–12）、圆角（0–48）、阴影开关。
- 拖动四角控制点自由调整尺寸（最小 120×64），面板中也可精确输入宽高。

### 2.3 图片

- 通过工具栏、快捷键 `I`、右侧面板插入本地图片；支持 PNG / JPG / JPEG / WebP，单张最大 30MB，过大时自动按最长边 2560px 等比缩小。
- 以 base64 Data URL 内嵌保存到 `.mindspace`，拷走项目文件不会丢图。
- 拖动移动、四角缩放、旋转（-180°–180°）、保持宽高比开关、复制 / 粘贴 / 删除、层级调整（置顶 / 置底 / 上移 / 下移）。
- 样式：圆角、边框色 / 宽度、阴影、不透明度（0.1–1）、填充方式（cover / contain / fill）、四边裁剪百分比（0–45%）。
- 图片与卡片一样带有 4 个连接锚点，可作为知识关系的起点或终点。

### 2.4 连接线与关系语义

- 从节点四边的锚点（上 / 右 / 下 / 左）拖出即可连接；连接模式为 Loose（任意锚点到任意锚点），创建后自动选中并打开连接线属性面板。
- 16 种关系类型，分为两组，语义与视觉样式完全独立：
  - 逻辑关系（8）：从属关系、包含关系、并列关系、组成关系、因果关系、推导关系、对比关系、关联关系
  - 补充关系（8）：举例说明、解释说明、支持论据、反驳关系、前置条件、时间顺序、引用关系、自定义关系
- 切换关系类型时更新预设名称，名称可自由改写；支持显示 / 隐藏标签，双击连接线或标签快速改名。
- 线条样式：路径（直线 / 折线 / 贝塞尔曲线）、线型（实线 / 虚线 / 点线）、箭头（无 / 单向 / 双向）、颜色、粗细（1–12）、标签背景色与文字色。
- 重连：选中连接线后拖动两端端点可修改起点 / 终点；非法重连（自连接、重复连接）保持原状。
- 防重复：相同方向与相同锚点对只允许一条连接线；允许反向连接；禁止自连接。
- 删除节点会级联删除相连连接线；删除连接线/节点均可撤销并完整恢复。

### 2.5 分组

- 选中若干节点后按 `G` 或点击左侧分组工具，自动按所选节点包围盒创建分组框，并把成员纳入分组。
- 拖动分组框可整体移动所有成员；分组可再调整大小、修改名称、颜色与背景。
- 分组面板支持取消分组（仅移除分组框，不删除成员）。
- 层级：支持将节点 / 分组置顶、置底、上移、下移。

### 2.6 画布辅助

- 背景：点阵、网格、纯色；背景色可选预设色板或自定义颜色；网格间距 8–80。
- 吸附到网格（snapToGrid）开关。
- 多选：`Ctrl` + 单击加选 / 减选、空白处拖动框选、`Ctrl+A` 全选、`Ctrl+C/X/V/D` 复制 / 剪切 / 粘贴 / 原地偏移复制一份。
- 对齐参考线：拖动节点时显示与其他节点的对齐辅助线；开启“吸附到节点”后松手时会贴合到对齐位置。
- 移动节点 / 框选过程中靠近画布边缘会触发自动平移。
- 右侧多选面板可批量对齐（左 / 水平居中 / 右 / 上 / 垂直居中 / 下）、等间距分布、批量改色与删除。

### 2.7 撤销 / 重做与历史

- 基于文档快照的完整撤销 / 重做栈，历史上限 100 步，覆盖：新增 / 删除 / 移动 / 缩放 / 旋转、文本与样式修改、连接线创建 / 重连 / 关系与样式变更、分组 / 取消分组、图片属性、画布设置、粘贴等。
- `Ctrl+Z` 撤销、`Ctrl+Y` 或 `Ctrl+Shift+Z` 重做；工具栏按钮带禁用态与标题提示。
- 拖动类操作以一次事务（beginTx / endTx）记录；同一属性的连续调整（如连续拖动滑块或点选颜色）在 1 秒内合并为一步撤销。

### 2.8 项目管理

- 新建（`Ctrl+N`）、打开（`Ctrl+O`）、保存（`Ctrl+S`）、另存为（`Ctrl+SShift`）、最近项目列表（最多 10 条，记录最后打开路径）、项目信息（名称、创建 / 更新时间、节点 / 连接线数量）。
- 项目名称显示在顶部工具栏与窗口标题，未保存时标题带 `●`。
- 未保存更改保护：新建 / 打开 / 关闭窗口时弹出“保存并继续 / 不保存 / 取消”三态确认。
- 自动保存：停止编辑 900ms 后写入崩溃恢复快照 `recovery.json`；若项目已有磁盘路径，同时静默保存到原文件。
- 崩溃恢复：下次启动若检测到恢复快照则自动载入并标记为未保存状态（同时显示提示），损坏的快照会被忽略并回退到上次项目。
- 关闭窗口前先冲刷（flush）挂起的保存，主进程另有 6 秒兜底防止卡死。
- 文件写入采用“临时文件 + fsync + rename”原子写入，避免写到一半损坏项目文件；单实例锁保证不会同时开两个实例（测试模式下关闭）。

### 2.9 导出

- **PNG**
  - 范围：全部内容 / 选中区域（选中区域仅在有选中项时可用，按选中节点及其内部连接线裁剪）
  - 清晰度：1x / 2x / 3x（实时显示输出像素尺寸）
  - 背景：白色 / 透明
  - 输出：`<项目名>-<YYYYMMDD-HHmm>.png`
- **PDF**
  - 范围：全部内容（选中区域不适用于 PDF）
  - 页面：A4 / A3 / 自定义（毫米，宽高可交换），纵向 / 横向
  - 页面适配：**自动分页（保持可读字号）** 按页面比例把画布切为多页；**适应单页** 将全部内容等比缩放居中到一页内，不裁剪内容
  - 输出分辨率：2x / 3x 高分辨率位图页面
  - 确认按钮上方实时显示预计页数、像素尺寸与警告；空画布不可导出
  - 输出：`<项目名>-<YYYYMMDD-HHmm>.pdf`
- 导出基于屏幕外的静态渲染舞台（不受当前视口缩放影响），导出前对话框展示当前设置下的摘要；导出完成后 Toast 提示保存路径，不会改动文档本身或其撤销历史。

### 2.10 键盘快捷键

| 分组 | 快捷键 | 功能 |
| --- | --- | --- |
| 项目 | `Ctrl+N` | 新建项目 |
| 项目 | `Ctrl+O` | 打开项目 |
| 项目 | `Ctrl+S` | 保存项目 |
| 项目 | `Ctrl+Shift+S` | 另存为 |
| 编辑 | `Ctrl+Z` | 撤销 |
| 编辑 | `Ctrl+Y` / `Ctrl+Shift+Z` | 重做 |
| 编辑 | `Ctrl+A` | 全选节点与连接线 |
| 编辑 | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | 复制 / 剪切 / 粘贴（每次粘贴偏移 24px） |
| 编辑 | `Ctrl+D` | 复制选中内容（原位偏移） |
| 编辑 | `Delete` / `Backspace` | 删除选中对象 |
| 编辑 | `Esc` | 退出编辑 → 回到选择工具 → 取消选择 |
| 视图 | 滚轮 / `Ctrl+滚轮` | 以指针为中心缩放画布 |
| 视图 | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 放大 / 缩小 / 适应全部内容 |
| 视图 | 按住 `Space` 拖动 / 鼠标中键或右键拖动 | 平移画布 |
| 工具 | `V` / `H` / `T` / `I` / `C` / `G` | 选择 / 平移 / 文本卡片 / 插入图片 / 连接线 / 分组 |
| 鼠标 | 双击空白处 | 新建文本卡片并进入编辑 |
| 鼠标 | 双击卡片 / 连接线或标签 | 编辑内容 / 修改关系名称 |
| 鼠标 | `Ctrl` + 单击 / 空白处拖动 | 多选 / 框选 |
| 鼠标 | 拖动锚点 / 重连端点 | 创建连接线 / 修改连接线起点或终点 |

> macOS 下所有 `Ctrl` 组合键对应 `Command`（界面显示为 `⌘`），`Shift` 显示为 `⇧`，重做使用 `⇧⌘Z`（同时兼容 `⌘Y`）；顶部菜单栏提供“文件 / 编辑 / 视图 / 窗口 / 帮助”原生 macOS 菜单（可用 `⌘/` 打开快捷键说明）。在输入框或卡片文本编辑状态下，`⌘C / ⌘X / ⌘V / ⌘Z / ⌘A` 等仍按系统原生文本编辑处理。

> 在输入框、文本域、下拉框或卡片内联编辑状态下，上表除 `Ctrl+S / Ctrl+O / Ctrl+N / Ctrl+Shift+S` 之外的快捷键不会触发，避免影响正常输入。

---

## 3. 快速开始

通用环境要求：Node.js ≥ 20（开发时使用 Node 24）、npm。Windows 打包使用 Windows x64；macOS 本机打包需要 macOS（Apple Silicon 或 Intel 均可生成两种架构的 DMG）。

```powershell
cd E:\mindspace
npm install          # 安装依赖（若访问 npm 官方源较慢可先设置 npm 镜像）
npm run dev          # 开发模式：Vite 热更新渲染进程 + esbuild 监听主进程/预加载 + 启动 Electron
npm run build        # 类型检查 + 打包主进程/预加载 + 构建渲染进程（输出 dist-electron/ 与 dist/）
npm start            # 以生产构建启动 Electron（先执行 npm run build）
npm run typecheck    # 仅 TypeScript 严格类型检查（渲染进程与 Node 侧两个 tsconfig）
npm run test:e2e     # 先 build，再运行全部 6 个 Playwright Electron E2E 套件
npm run icon         # Windows 图标：由 build/icon.png 生成 build/icon.ico
npm run icon:mac     # macOS 图标：生成 build/icon.icns（Windows/macOS 均可运行，无需 iconutil）
npm run dist         # 构建并打包 Windows x64 NSIS 安装包到 release/（原配置保持不变）
npm run dist:dir     # 构建并输出 Windows 未打包目录 release/win-unpacked/
npm run dist:mac     # [在 macOS 上运行] 同时生成 arm64 与 x64 两个 DMG
npm run dist:mac:arm64
npm run dist:mac:x64
```

### 3.1 Windows 打包（原有配置，保持不变）

`electron-builder.yml` 中原有的 `win` / `nsis` 配置完整保留；`npm run dist` 仍输出 `release/MindSpace-Setup-1.0.0-x64.exe`。`electron-builder.yml` 已配置 `electronDownload.mirror` 指向 npmmirror；如网络受限，可在 PowerShell 中显式设置环境变量后打包：

```powershell
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'
npm run dist
```

说明：当前 Windows 打包环境为 Windows 11 ARM64，产物目标为 `win x64` 的 NSIS 安装包（`arch: x64`），由 electron-builder 交叉构建完成；安装包经静默安装 / 启动 / 卸载验证。

Windows 打包要点（`electron-builder.yml`）：

- `asar: true`、`compression: maximum`，仅打包 `dist/`、`dist-electron/` 与 `package.json`（依赖已由 Vite/esbuild 打进产物，运行时无需 `node_modules`）
- `nsis`：向导式安装（`oneClick: false`）、允许修改安装目录、允许提权、按用户安装、创建桌面与开始菜单快捷方式、卸载时保留用户数据（`deleteAppDataOnUninstall: false`）、安装界面语言简体中文优先
- 产物：`release/MindSpace-Setup-1.0.0-x64.exe`（及 `.blockmap`、`release/win-unpacked/`、`release/builder-debug.yml`）

### 3.2 macOS 打包（Mac 本机）

在 macOS 终端执行：

```bash
git clone https://github.com/Phylliswwang/mindspace.git
cd mindspace
npm ci
npm run dist:mac          # 同时生成 arm64 与 x64
# 或者只构建一种架构：
npm run dist:mac:arm64    # Apple Silicon
npm run dist:mac:x64      # Intel
```

macOS 打包配置（`electron-builder.yml` 新增 `mac` / `dmg`，不改动 `win` / `nsis`）：

- `mac.target`：`dmg`，架构 `arm64` 与 `x64`
- `mac.icon`：`build/icon.icns`（由 `npm run icon:mac` 生成，包含 16/32/64/128/256/512/1024 多尺寸 PNG 表示）
- `mac.identity: "-"`：显式使用 **ad-hoc 签名**（不需要 Apple 开发者证书也能在 Apple Silicon 上启动）
- `hardenedRuntime: false`、`gatekeeperAssess: false`：避免 ad-hoc 签名与强化运行时/库校验冲突导致应用无法启动
- `dmg.artifactName`：`MindSpace-${version}-${arch}.${ext}`；`dmg.writeUpdateInfo: false`（不生成自动更新元数据）
- 产物：`release/MindSpace-1.0.0-arm64.dmg`、`release/MindSpace-1.0.0-x64.dmg`，以及 `release/mac-arm64/`、`release/mac/` 未打包目录

说明：Windows 无法在本地生成或验证 DMG（需要 macOS 的 `hdiutil` / `codesign` 等工具），因此在 Windows 上只完成源码、图标与配置；实际 DMG 由 GitHub Actions 的 macOS Runner（推荐）或你自己的 Mac 生成。当前为**未签名 / 未公证测试版本**，正式对外分发前需要 Apple Developer ID 证书并配置 notarization。

### 3.3 GitHub Actions 云端构建与下载 DMG（无需 Mac）

工作流文件：`.github/workflows/build-macos.yml`。使用 GitHub 托管的 `macos-latest` Runner 矩阵构建 `arm64` 与 `x64`：

- 自动 checkout，安装 Node.js 24 并启用 npm cache
- `npm ci` 自动安装依赖
- 每种架构执行 `npm run dist:mac:${arch}`：依次完成类型检查、主进程/预加载构建、渲染进程构建、electron-builder 生成 DMG
- 使用 `file` 与 `shasum -a 256` 校验生成的 DMG
- 以 Artifact 形式上传：`MindSpace-macOS-arm64`、`MindSpace-macOS-x64`（保留 30 天）；Artifact 为 zip 压缩包，解压后即 `.dmg`
- 工作流本身只上传 Actions Artifact，不会自动创建 GitHub Release；当前 `v1.0.0` Release 已附带两个 DMG 附件（由维护者下载 Artifact 后发布）

触发方式：

1. **手动触发（推荐）**：打开 GitHub 仓库页面 → `Actions` → 左侧选择 **Build macOS DMG** → 点击 **Run workflow** → Branch 选择 `main` → 点击绿色的 **Run workflow**。注意：`workflow_dispatch` 只能触发默认分支（本仓库为 `main`）上存在的工作流文件，因此需先把包含该工作流的改动推送到 `main`。
2. **自动触发**：推送到 `main` 且改动涉及 `electron/**`、`src/**`、`scripts/**`、`build/icon.icns`、`electron-builder.yml`、`package.json`、`package-lock.json` 或工作流文件本身时自动运行。

下载 DMG（任选其一）：

1. **从 GitHub Release 直接下载（推荐，无需登录）**：打开 <https://github.com/Phylliswwang/mindspace/releases/tag/v1.0.0>，在 **Assets** 区域下载 `MindSpace-1.0.0-arm64.dmg` 或 `MindSpace-1.0.0-x64.dmg`。Release 说明中附有文件大小与 SHA-256 校验值。
2. **从 Actions Artifact 下载**：进入对应的工作流运行页面，等待 `Build macOS arm64 DMG` 与 `Build macOS x64 DMG` 两个任务都变成绿色对勾；在页面底部 **Artifacts** 区域点击 `MindSpace-macOS-arm64.zip` 或 `MindSpace-macOS-x64.zip` 下载（需登录 GitHub 账号，Artifact 保留 30 天），解压得到 `MindSpace-1.0.0-arm64.dmg` / `MindSpace-1.0.0-x64.dmg`。

### 3.4 macOS 安装与首次启动（未签名测试版）

1. 确认 Mac 架构：Apple Silicon（M1 / M2 / M3 / M4 等）下载 `MindSpace-1.0.0-arm64.dmg`；Intel Mac 下载 `MindSpace-1.0.0-x64.dmg`。
2. 双击打开 `.dmg`，将 `MindSpace` 拖入 `Applications`（应用程序）文件夹，然后推出磁盘映像。
3. 首次启动若出现“无法打开，因为无法验证开发者”或类似提示：
   - 在“应用程序”中右键点击 `MindSpace` → 选择 **打开** → 在弹窗中再次点击 **打开**；
   - 或进入 **系统设置 → 隐私与安全性**，在底部安全提示处点击 **仍要打开**；
   - 若仍提示“已损坏，无法打开”或应用被隔离属性阻止（未签名/未公证版本的常见情况），可在终端执行：
     ```bash
     xattr -dr com.apple.quarantine /Applications/MindSpace.app
     ```
     然后重新打开应用。该命令仅移除你信任应用的隔离属性。
4. macOS 上应用数据位于 `~/Library/Application Support/MindSpace`（`settings.json` 记录最近项目，`recovery.json` 保存崩溃恢复快照）；关闭窗口后应用会驻留 Dock，点击 Dock 图标可重新打开窗口，`⌘Q` 退出应用。`.mindspace` 项目文件与 Windows 版完全相同，可互相拷贝打开。

---

## 4. 目录结构

```
E:\mindspace
├─ electron/
│  ├─ main.ts                 # 主进程：窗口创建、安全策略、关闭前冲刷、IPC 注册、macOS 原生菜单与退出生命周期
│  ├─ preload.ts              # 预加载：contextBridge 暴露 window.mindspace，缓冲/转发 macOS 菜单命令
│  └─ ipc/files.ts            # 文件 IPC：打开/保存/另存/恢复快照/最近项目/选图/导出写盘/原子写入
├─ src/
│  ├─ main.tsx / App.tsx      # 渲染进程入口与布局
│  ├─ shared/
│  │  ├─ types.ts             # 文档、节点、连接线、导出等类型定义（schema v1）
│  │  ├─ constants.ts         # 卡片/关系/样式预设、默认值、上限常量
│  │  └─ ipc.ts               # IPC 通道名、菜单/原生编辑命令、请求/响应类型、MindSpaceAPI 接口
│  ├─ store/
│  │  ├─ documentStore.ts     # 文档状态 + 全部编辑动作 + 撤销/重做 + 剪贴板 + 分组
│  │  └─ uiStore.ts           # UI 状态：工具、编辑目标、参考线、对话框、Toast、导出选项
│  ├─ lib/
│  │  ├─ project.ts           # .mindspace 解析、字段归一化/校验、序列化
│  │  ├─ platform.ts          # 渲染进程平台识别：Ctrl / ⌘、Shift / ⇧ 快捷键显示
│  │  ├─ geometry.ts / color.ts / image.ts / id.ts / debug.ts
│  ├─ features/
│  │  ├─ toolbar/             # TopBar、LeftToolbar、Logo
│  │  ├─ canvas/              # CanvasView、nodes/（TextCardNode、ImageNode、GroupNode、NodeHandles…）、edges/RelationEdge
│  │  ├─ inspector/           # Inspector 及画布/卡片/图片/分组/连接线/多选 子面板与通用控件
│  │  ├─ project/             # useProjectManager（打开/保存/自动保存/恢复/关闭冲刷）
│  │  ├─ export/              # ExportDialog、ExportStage（静态渲染舞台）、exporter（PNG/PDF）
│  │  ├─ shortcuts/           # useGlobalShortcuts（键盘快捷键 + macOS 菜单命令路由）
│  │  ├─ images/importImages.ts
│  │  └─ dialogs/             # ConfirmDialog、ShortcutsDialog、Toast
│  └─ styles/global.css       # 全部界面样式
├─ scripts/                   # build-electron.mjs、dev.mjs、make-icon.mjs、make-mac-icon.mjs
├─ build/                     # icon.png / icon.ico / icon.icns
├─ .github/workflows/         # build-macos.yml：GitHub Actions macOS arm64 / x64 DMG 云端构建
├─ tests/e2e/
│  ├─ lib.mjs                 # 启动器、断言、像素/PDF 校验、鼠标操作辅助
│  ├─ run.mjs                 # 套件运行器（支持 --suite=a,b 过滤）
│  ├─ smoke.mjs / _packaged.mjs
│  └─ suites/                 # cards / edges / groups-images / canvas-tools / project / export
├─ dist/ dist-electron/       # 构建产物（渲染进程 / 主进程与预加载）
├─ release/                   # Windows 安装包与未打包目录；Mac 本机打包时也输出 DMG 到此
├─ electron-builder.yml / vite.config.ts / tsconfig*.json / package.json
```

架构约定：

- **状态分离**：画布文档状态（节点、连接线、画布设置、视口、历史、脏标记）集中在 `documentStore`，界面状态（当前工具、编辑目标、参考线、对话框、导出设置、Toast）集中在 `uiStore`。
- **React Flow 集成**：`@xyflow/react` 负责视口变换、拖拽、框选与渲染；文档节点使用自定义类型 `text | image | group`，连接线使用自定义边 `relation`；所有节点 / 图片 / 连接线均通过 `crypto.randomUUID()` 生成唯一 ID（带业务前缀如 `txt_`、`img_`、`grp_`、`edge_`）。
- **撤销/重做**：`documentStore` 在每次带历史的变更前记录 `{nodes, edges, canvas}` 快照，拖动 / 内联编辑等使用 `beginTx`/`endTx` 合并为单条历史。

---

## 5. 项目文件格式（`.mindspace`）

单个 UTF-8 JSON 文件，`schemaVersion: 1`。读取时会逐字段校验并对缺失或非法值回退到默认值，因此旧版本/手工编辑的文件在字段不全时也能打开。

```jsonc
{
  "schemaVersion": 1,
  "meta": {
    "id": "prj_xxx",
    "name": "项目名称",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:00:00.000Z"
  },
  "canvas": {
    "background": "dots",            // dots | grid | solid
    "backgroundColor": "#F5F6FA",
    "gridSize": 20,                  // 8–80
    "snapToGrid": false,
    "showGuides": true,
    "snapToNodes": true
  },
  "viewport": { "x": 0, "y": 0, "zoom": 1 },   // zoom 0.05–4
  "nodes": [
    {
      "id": "txt_xxx", "type": "text",
      "position": { "x": 140, "y": 72 }, "width": 240, "height": 112,
      "data": {
        "title": "标题", "body": "正文",
        "cardType": "normal",        // normal | core | subtopic | question | conclusion | important | todo
        "style": {
          "background": "#FFFFFF", "color": "#1F2937", "fontSize": 15,
          "bold": false, "italic": false, "align": "left",
          "borderColor": "#E2E8F0", "borderWidth": 1, "borderRadius": 12, "shadow": true
        }
      }
    },
    {
      "id": "img_xxx", "type": "image",
      "position": { "x": 386, "y": 253 }, "width": 320, "height": 200,
      "data": {
        "assetId": "asset_xxx", "name": "diagram.png", "mime": "image/png",
        "dataUrl": "data:image/png;base64,...",   // 图片内嵌在项目文件中
        "naturalWidth": 320, "naturalHeight": 200,
        "keepAspectRatio": true, "rotation": 0,
        "style": {
          "borderRadius": 10, "borderColor": "#E2E8F0", "borderWidth": 0, "shadow": true,
          "opacity": 1, "objectFit": "cover",
          "crop": { "top": 0, "right": 0, "bottom": 0, "left": 0 }
        }
      }
    },
    {
      "id": "grp_xxx", "type": "group",
      "position": { "x": 100, "y": 20 }, "width": 800, "height": 400,
      "data": { "label": "分组 1", "color": "#6366F1", "background": "rgba(99, 102, 241, 0.07)", "memberIds": ["txt_xxx", "img_xxx"] }
    }
  ],
  "edges": [
    {
      "id": "edge_xxx", "source": "txt_xxx", "target": "txt_yyy",
      "sourceHandle": "right", "targetHandle": "left",   // top | right | bottom | left
      "data": {
        "relation": { "type": "association", "name": "关联关系", "showLabel": true },
        "style": {
          "path": "bezier",           // straight | step | bezier
          "lineStyle": "solid",       // solid | dashed | dotted
          "arrow": "end",             // none | end | both
          "color": "#64748B", "width": 2, "labelBg": "#FFFFFF", "labelColor": "#334155"
        }
      }
    }
  ]
}
```

关系类型 `relation.type` 取值：`subordinate`（从属关系）、`inclusion`（包含关系）、`parallel`（并列关系）、`composition`（组成关系）、`causality`（因果关系）、`derivation`（推导关系）、`contrast`（对比关系）、`association`（关联关系）、`example`（举例说明）、`explanation`（解释说明）、`evidence`（支持论据）、`rebuttal`（反驳关系）、`precondition`（前置条件）、`sequence`（时间顺序）、`citation`（引用关系）、`custom`（自定义关系）。

应用数据（`app.getPath('userData')`）：

- Windows：`%APPDATA%\MindSpace`
- macOS：`~/Library/Application Support/MindSpace`

文件内容：

- `settings.json`：最近项目列表（最多 10 条）与最后打开路径
- `recovery.json`：未保存内容的崩溃恢复快照（保存成功后清除）

> `.mindspace` 文件结构与 `schemaVersion: 1` 在 Windows 与 macOS 上完全一致；最近项目列表只保存各平台本地路径，因此“最近打开”记录不会跨平台直接迁移，但项目文件本身可以直接拷贝打开。

---

## 6. 安全与进程边界

- `BrowserWindow.webPreferences`：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`。渲染进程没有任何 Node.js 权限。
- 预加载脚本 `electron/preload.ts` 通过 `contextBridge.exposeInMainWorld('mindspace', …)` 仅暴露 `MindSpaceAPI` 白名单方法（见 `src/shared/ipc.ts`）；所有文件读写都在主进程 `electron/ipc/files.ts` 中完成，并校验参数类型与路径。macOS 菜单命令（`onMenuCommand`）与原生文本编辑请求（`nativeEdit`）同样经过白名单校验。
- 禁止打开新窗口（`setWindowOpenHandler` 一律 deny）与 webview（`will-attach-webview` 阻止）；`will-navigate` 仅允许开发服务器或本地 `file://` 应用页面。
- Windows 保持 `Menu.setApplicationMenu(null)`，全部快捷键由渲染进程统一处理；macOS 注册原生中文应用菜单（MindSpace / 文件 / 编辑 / 视图 / 窗口 / 帮助），菜单项只发送受控命令给渲染进程。编辑类命令在输入框或卡片编辑态调用 `webContents` 的原生文本编辑，否则执行画布节点操作，避免菜单加速键与画布快捷键重复触发。
- 打开/保存/选图均通过主进程 `dialog` 完成；写入使用原子写入；关闭流程由主进程与渲染进程握手（`before-close` → `confirm-close` / `cancel-close`）。macOS 上关闭最后一个窗口后应用驻留 Dock（`activate` 时重建窗口），`⌘Q` 退出应用；关闭前仍会冲刷保存，保存失败会取消退出。

---

## 7. 自动化测试

`tests/e2e` 使用 Playwright 直接驱动真实 Electron 窗口（Electron 可执行文件来自 devDependencies），验证渲染层、Zustand 状态与主进程 IPC 写盘的真实行为。

```powershell
npm run test:e2e                              # 完整：先 build，再跑全部 6 个套件（约 3 分钟）
node tests/e2e/run.mjs                        # 直接跑全部套件（使用已有构建）
node tests/e2e/run.mjs --suite=edges,export   # 只跑指定套件
node tests/e2e/smoke.mjs                      # 启动冒烟检查
node tests/e2e/_packaged.mjs [exePath]        # 启动 release/win-unpacked/MindSpace.exe 并检查桥接/标题/版本/错误
```

**最近一次完整运行结果：6 个套件，1385 条断言全部通过，0 失败，耗时约 184 秒。**

| 套件 | 文件 | 断言数 | 覆盖内容 |
| --- | --- | --- | --- |
| Suite 1 · 卡片编辑与文字样式 | `suites/cards.mjs` | 166 | 新建/编辑卡片（标题、正文、中文输入、Esc 取消）、7 种卡片类型预设、全部文字样式属性、字号/圆角/边框范围、尺寸调整、复制/粘贴/删除、撤销/重做、快捷键、快捷键说明弹窗 |
| Suite 2 · 连接线与关系语义 | `suites/edges.mjs` | 187 | 锚点拖出建线、16 种关系类型与分组、类型切换与预设名称、名称内联编辑与标签显示/隐藏、路径/线型/箭头/颜色/粗细/标签样式、端点重连（含非法重连）、防重复/反向/自连接、连接工具、级联删除与撤销、连接线跟随节点移动与尺寸变化 |
| Suite 3 · 分组与图片 | `suites/groups-images.mjs` | 204 | 分组创建、整体移动、调整大小、改名与配色、取消分组、层级调整；图片插入（PNG/WebP/JPEG 等）、缩放、旋转、保持比例、裁剪、填充方式、圆角/边框/阴影/不透明度、复制删除、层级、内嵌 dataURL 校验 |
| Suite 4 · 画布工具与交互 | `suites/canvas-tools.mjs` | 357 | 工具切换与提示、文本工具双击/单击创建、平移（空格/中键/平移工具）、缩放（滚轮、Ctrl+滚轮、按钮、快捷键、范围限制）、适应内容、框选与多选、参考线与吸附、批量对齐/分布、画布背景/颜色/网格/吸附设置、历史合并 |
| Suite 5 · 项目管理、自动保存与恢复 | `suites/project.mjs` | 222 | 新建/打开/保存/另存为、保存状态与标题脏标记、未保存更改三态确认、最近项目与项目信息、自动保存到原文件、崩溃恢复快照与损坏快照回退、关闭前冲刷、跨实例打开、JSON 往返一致性 |
| Suite 6 · 导出 PNG 与 PDF | `suites/export.mjs` | 249 | PNG 默认设置与 1x/2x/3x、白底/透明底色与像素采样、全部/选中区域、对话框摘要与尺寸；PDF A4/A3/自定义毫米、纵横向、自动分页与适应单页、2x/3x 页面数估算与真实多页 PDF 解析（MediaBox、页数、内嵌图像）、选中区域 PDF、空画布保护、取消/关闭、导出文件命名与归档 |

测试模式钩子（仅当环境变量存在时生效，生产正常启动不触发）：

- `MINDSPACE_TEST_DIR=<dir>`：主进程的文件对话框变为确定性行为——打开优先取 `<dir>/open.mindspace`，否则取 `<dir>` 下第一个 `.mindspace`；保存写入 `<dir>/<建议文件名>`；选图读取 `<dir>/images` 下全部 `png/jpg/jpeg/webp`；导出写入 `<dir>`；同时跳过单实例锁。
- `MINDSPACE_USER_DATA=<dir>`：把 `userData` 重定向到临时目录，测试不会污染真实的 `%APPDATA%\MindSpace`。
- 测试模式下拦截窗口 `close` 事件以验证“关闭前冲刷”流程，并弹出应用内确认框。
- 渲染进程只读调试钩子 `window.__mindspaceDebug = { doc(), ui() }`（`src/lib/debug.ts`），仅供调试与测试读取当前 store 状态，不提供任何写操作。

说明：由于自动化环境无法操作用户本机的真实系统文件对话框，套件通过上述 `MINDSPACE_TEST_DIR` 钩子走确定性路径；原生系统对话框的样式与系统集成（以及 NSIS 安装向导界面）不在自动化断言范围内，安装包通过静默安装 + 启动打包后的 `MindSpace.exe`（`_packaged.mjs`）+ 卸载流程单独验证。

macOS 说明：现有 6 个 E2E 套件针对 Windows 的 `Ctrl` 文案与键盘按键编写，未在 macOS Runner 上运行；macOS 版本由 `.github/workflows/build-macos.yml` 在真实 macOS Runner 上完成类型检查、构建、ad-hoc 签名与 DMG 产物校验。Windows 本机回归仍覆盖全部 1385 条断言，以确保新增平台适配没有破坏原有功能。

测试残留清理：每个通过的套件结束后，运行器会自动删除本次运行创建的临时测试目录（位于系统 `%TEMP%\mindspace-e2e-*`）与空的 Playwright 产物目录；失败的套件会保留临时目录便于排查。`_packaged.mjs` 同样在退出前清理自己的临时目录。

---

## 8. 已知问题与限制

1. **安装包未签名**：
   - Windows：SmartScreen 可能提示“未知发布者”，需手动选择“仍要运行”；安装/卸载会触发 UAC 提示（允许提权，按用户安装）。
   - macOS：仅使用 ad-hoc 签名，未使用 Apple Developer ID 签名也未公证；首次打开可能触发 Gatekeeper 提示，需要右键“打开”或到“系统设置 → 隐私与安全性”中允许，必要时执行 `xattr -dr com.apple.quarantine /Applications/MindSpace.app`（详见 3.4 节）。如需正式分发，应配置 Apple Developer ID 证书与 notarization。
2. **PDF 为位图页面**：PDF 每一页都是高分辨率位图渲染（非矢量文字）。自动分页按页面大小对画布切片，跨越页面边界的节点/文字/连接线会被页缝切开；需要完整单页展示时请选择“适应单页”。内容极大时导出器会自动降低倍率并给出提示。导出文件名精确到分钟（`YYYYMMDD-HHmm`），同一分钟内重复导出同名文件会被覆盖。
3. **撤销/重做与选中的细节**：撤销/重做后连接线不保留选中状态；撤销“删除”不会重新选中被恢复的节点；连续调整同一属性在 1 秒内合并为一步撤销。
4. **拖动阈值**：节点拖动阈值为 1px，自动化快速合成拖动可能产生 1–3px 的偏差；连接拖拽接近画布边缘 40px 内会触发自动平移（E2E 辅助函数已加入对罕见视口漂移的恢复保护）。
5. **框选为完全包含模式**：采用 React Flow 默认 `SelectionMode.Full`，只有完全落在框选矩形内的节点才会被选中。
6. **分组是可视框架**：成员通过 `memberIds` 记录并由分组驱动一起移动；单独拖动成员或框选不会自动改变成员关系，成员维护通过分组/取消分组完成。
7. **对损坏文件的宽容解析**：手工编辑或损坏的 `.mindspace` 中缺失、非法的字段会回退到默认值而不是报错拒绝打开；若需要严格校验可查看 `src/lib/project.ts` 的归一化规则。
8. **平台与窗口**：支持 Windows x64（NSIS `.exe`）与 macOS arm64 / x64（分别打包的两个 DMG，非 universal 通用包）；Linux 未配置安装包。单窗口单项目，无多标签页 / 多窗口分屏；macOS 关闭窗口后应用驻留 Dock，需使用 `⌘Q` 完全退出。
9. **原生对话框未纳入自动化**：见第 7 节说明。
10. **历史与图片上限**：撤销历史上限 100 步；单张图片 ≤ 30MB、最长边超过 2560px 时自动等比缩小后内嵌；图片以 base64 存储，大量高分辨率图片会显著增大 `.mindspace` 文件体积。
11. **无自动布局 / 无模板库**：节点位置完全由用户自由摆放，不提供一键自动排版、主题模板或云同步。
12. **macOS 构建环境限制**：DMG 只能在 macOS 上生成（当前通过 GitHub Actions 的 `macos-latest` Runner）；Windows 本机无法直接产出或运行 macOS 构建。GitHub Actions Artifact 保留 30 天且需要登录 GitHub 下载，工作流不会自动上传到 Release；当前 `v1.0.0` 的 DMG 已作为 Release 附件发布，过期后可从 Release 长期下载。
