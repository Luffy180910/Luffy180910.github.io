# Luffy's Space (`Luffy180910.github.io`)

一个零构建依赖的纯静态个人空间，遵循**古典数理专著（Monograph）**视觉秩序，采用「夜读 **Night Study** / 纸墨 **Paper & Ink**」亮暗双主题、零圆角发丝细线体系、黄金分割对开版面与本地化 KaTeX 数学排版，涵盖技术文章、数学与算法笔记、3D WebGL 交互作品，以及游戏视频与生活记录，由 GitHub Pages 直接托管。

- **主域名**：<https://luffy-d.me/>
- **GitHub Pages**：<https://luffy180910.github.io/>

---

## 站点板块与信息架构

全站按「**§1 文章 / §2 笔记 / §3 作品 / §4 玩乐**」四组一级入口组织，根路径 `index.html` 采用 $1 : 1.618$ 黄金比例对开扉页（左栏为专著目录扉页，右栏为 `FIG. 1` 交互傅里叶图版与泛音配乐台；`pages/home/index.html` 仅作为旧链接的 `noindex` 跳转壳保留）：

| 板块 | 路径 | 内容简介 |
| --- | --- | --- |
| **首页** | `index.html` | 站点门户：四组核心入口 + 「烨神」傅里叶级数动态手写图版 |
| **文章** | `pages/blog/` | 随笔、技术译文与古文收藏（弗洛伊德纪念文、SEU Love Story、What CS Majors Should Know、春游梅花山、滕王阁序等） |
| **笔记** | `pages/notes/index.html` | 数学、算法与面试题三个专题的聚合索引页 |
| ↳ 数学 | `pages/mathematics/` | RSA 加密算法、博弈论基础、苏格拉底的麦穗（最优停止问题）、非负矩阵（Perron-Frobenius 理论与矩阵博弈） |
| ↳ 算法 | `pages/algorithm/` | 群体智能与最优化可视化：Boids 鸟群模型（含独立交互演示页 `boid-model/boids-model.html`）与 2D/3D TSP 模拟退火 |
| ↳ 面试题 | `pages/hots/index.html` | 量化面试题手记：23 道题（逻辑、数论、几何、组合、博弈、概率，改编自《Heard on the Street》），逐条提示、参考解析与个人点评 |
| **作品** | `projects/index.html` | 交互作品聚合目录页 |
| ↳ 频谱分析台 | `projects/music-analyzer/index.html` | 通用 STFT 声学分析三图版 + 五种声画几何可视化（泛音茎叶图、李萨如复调结、驻波泛音弦、音级余晖圆、「烨神」XY 示波器音乐），支持拖入本地音频离线解析 |
| ↳ WebGL | `projects/webgl-coursework/` | 基于 Three.js 的视觉计算三维渲染与物理模拟项目（基础版与进阶版双页面，右下角可互相切换） |
| **玩乐** | `pages/play/index.html` | 视频集锦、原神立绘与德州牌局的聚合索引页 |
| ↳ 视频 | `pages/video/index.html` | League of Legends 精彩集锦画廊（9 段视频，封面网格按需点播、自动记忆播放进度） |
| ↳ 原神 | `pages/genshin/index.html` | 原神角色立绘画廊（图片懒加载） |
| ↳ 德州 | `pages/texas/index.html` | 德州扑克牌局记录与战绩统计面板 |

### 量化面试题手记说明

`pages/hots/` 是一个按 URL hash 路由的单页：`hots.js` 读取同目录的 `data.json` 渲染目录（`#/`）、题目索引（`#/all`、`#/tp/<题型>`）和单题页（`#/p/<编号>`）。

- **新增或修改题目**：只改 `data.json`。每题的字段含义写在 `hots.js` 文件头注释里，`tests/test_hots_data.py` 会校验字段结构、编号格式与公式写法。
- **公式**：用 `$…$` 包裹，由 KaTeX 渲染；JSON 里的反斜杠要写成 `\\`（如 `\\sqrt{5}`），公式里的百分号写成 `\\%`。
- **开场题**：把 `pin` 设为 `true` 的题会放进目录页的开场题轮播；一题都没标时取前 8 题。
- **旧地址**：根目录的 `hots/index.html` 只是跳转壳，会把 `/hots/#/p/P03` 这类旧链接连同 hash 转到 `/pages/hots/`。

### WebGL 作品说明

`projects/webgl-coursework/` 包含 Visual Computing 课程作业的两个版本，页面右下角均提供版本切换入口：

- **基础版（`WebGL.html`）**：基于 Three.js 与 `OBJLoader` 实现立方体与 Stanford Bunny（`bunny-5000.obj`）的多模式渲染及相机控制，支持键盘交互：
  - **立方体渲染模式**：`F` 面模式 · `E` 线框模式 · `V` 顶点模式 · `T` 光照材质模式
  - **Bunny 模型模式**：`B` 面模式 · `N` 线框模式 · `M` 顶点模式
  - **模型旋转**：`X` / `Y` / `Z` 绕对应坐标轴旋转立方体
  - **相机平移**：`W` 上 · `S` 下 · `A` 左 · `D` 右 · `↑` 前进 · `↓` 后退
  - **相机环绕（Orbit）**：`I` 向上 · `K` 向下 · `J` 向左 · `L` 向右
- **进阶版（`CM-WebGL/WebGL-Coursework.html`）**：集成 `dat.gui` 参数控制面板与 `cannon-es` 刚体物理引擎，支持六面贴图骰子物理掷骰模拟、模型开关与三轴旋转重置。

---

## 技术架构

- **纯静态零构建**：全部页面由原生 HTML / CSS / JavaScript 手写维护，无打包器或静态站点生成器依赖；仓库根目录即站点根目录，推送至 `main` 分支即可上线。
- **亮/暗双主题设计系统**：
  - 暗色主题 **Night Study**（默认，`assets/site/base.css`）：暖炭黑背景、柔和黄铜强调色、衬线展示标题与发丝分隔线。
  - 亮色主题 **Paper & Ink**（`assets/site/base-light.css`）：暖白纸底、深墨正文与墨蓝强调色。
  - 各页面 `<head>` 内同步加载 `assets/js/theme.js`，在首屏渲染前完成样式表切换，避免闪烁；用户选择持久化在 `localStorage`（`dsh-theme`），并支持 URL 参数 `?theme=light` / `?theme=dark` 强制指定。早期重构遗留的 `--neon-*` / `--glow-*` 等 CSS 变量名作为语义别名保留，使 `assets/site/pages/*.css` 页面级样式无需改动即可适配双主题。
- **泛音列字号与 Computer Modern 排版**：全站字号都是同一基频 `--f`（正文 17px 的 1/8）的整数倍，即 `--partial-5` … `--partial-24`，正文为第 8 泛音，标题依次为纯五度（12）、八度（16）与十二度（24）；窄屏只改 `--f`，比例保持不变。西文复用 KaTeX 自带的 `KaTeX_Main` 字体（Computer Modern），中文回落到宋体；正文与公式统一缩放 1.1 倍，使正文字母与公式字母完全一致。该区块在两份主题样式表中逐字相同，由 `tests/test_type_scale.py` 校验。
- **客户端动态导航**：全站页面统一引入 `assets/js/nav.js`，自动在页面顶部注入毛玻璃固定导航栏 `#cyber-nav`（含「首页 / §1 文章 / §2 笔记 / §3 作品 / §4 玩乐」、亮暗主题切换按钮）及移动端（`<= 768px`）全屏汉堡菜单，并基于最长路径前缀自动高亮当前所属板块。
- **首页交互傅里叶图版（`FIG. 1`）**：`assets/js/fourier-bg.js` 空闲加载 `assets/data/fourier-yeshen.json`（由 Manim 工程导出的「烨神」二字各 600 项傅里叶系数），通过三级旋转圆（A/B/C 按归一化半径分级落墨）与 18 节向量链实时绘制笔迹（单字 24s，完整双字循环约 53s）。图版支持 **`N = 12 / 60 / 600` 三档谐波阶数实时切换**与重绘控制，笔墨对比度随亮/暗主题自适应，内置帧率监测降级策略及 `prefers-reduced-motion` 静态成图兜底。
- **智能双模傅里叶配乐（`fourier-audio.js`）**：主页内置 `Ⅰ（泛音毛毡钢琴）`、`Ⅱ（古典巴洛克复调）`、`Ⅲ（自然泛音列音景）` 三首曲目切换，首次页内交互自动轻柔淡入并记忆静音偏好。播放器优先按需流式加载 `assets/audio/fourier-{1,2,3}.mp3`（Google Flow Music 导出音轨）；当音频文件尚未放入时，自动无缝回退至内置 Web Audio 正弦泛音合成引擎实时演奏。
- **本地化 KaTeX 数学排版**：`assets/vendor/katex/` 本地托管精简版 KaTeX 样式、核心脚本与 WOFF2 数学字体（无外部 CDN 依赖），配合 `assets/js/math.js` 与专著学术环境样式（`.math-env` 定理/定义/推论块与 `.proof` 证明块）渲染标准公式。
- **弱网友好的视频点播与本地化资源**：针对 GitHub Pages 国内访问带宽限制，视频画廊（`pages/video/videos.js` + `gallery.js`）采用 `preload="none"` 封面网格，点击后按需流式加载 `assets/video/480p/` 下的 480p H.264（`~870kbps`、`+faststart`）副本，并在 `localStorage` 中按片段记忆播放位置（1080p 原始母带保留在 `assets/video/` 下不直接对外加载）。全站第三方脚本与模型（Three.js、`OBJLoader`、`dat.gui`、`bunny-5000.obj`）均随仓库本地托管，仅进阶版 WebGL 通过 ES Module 按需从 CDN 加载 `cannon-es`。

---

## 目录结构

```text
.
├── index.html                      # 站点真实首页（四组入口 + 傅里叶字纹图版）
├── CNAME                           # 自定义域名配置 (luffy-d.me)
├── favicon.ico                     # 全站图标
├── hots/                           # 旧 /hots/ 地址的 noindex 跳转壳（保留 hash）
├── pages/                          # 核心内容与聚合页面
│   ├── home/                       # 旧版首页 URL 的 noindex 跳转壳
│   ├── blog/                       # 文章列表页与博文页面
│   ├── notes/                      # 「笔记」聚合页（数学 + 算法）
│   ├── mathematics/                # 数学专题笔记（4 篇）
│   ├── algorithm/                  # 算法可视化与 Boids 交互演示页
│   ├── hots/                       # 量化面试题手记 (index.html, hots.js, data.json)
│   ├── play/                       # 「玩乐」聚合页（视频 + 原神 + 德州）
│   ├── video/                      # 视频画廊页 (index.html, videos.js, gallery.js)
│   ├── genshin/                    # 原神立绘画廊页
│   └── texas/                      # 德州战绩统计页
├── projects/
│   ├── index.html                  # 「作品」聚合索引页
│   ├── music-analyzer/             # 傅里叶声学与音乐频谱分析台
│   └── webgl-coursework/           # WebGL 3D 渲染与物理模拟项目（基础版 + CM-WebGL 进阶版）
├── assets/
│   ├── site/
│   │   ├── base.css                # 默认暗色主题样式系统 (Night Study)
│   │   ├── base-light.css          # 亮色主题样式系统 (Paper & Ink)
│   │   ├── generated-list-pages.css# 列表页通用样式
│   │   ├── video-gallery.css       # 视频封面网格与播放器样式
│   │   ├── pages/                  # 按页面拆分的独立样式表（含 music-analyzer.css 等）
│   │   └── media/                  # 站点 Logo 与社交分享封面 (og-cover.png)
│   ├── js/
│   │   ├── theme.js                # 首屏前亮/暗主题引导与状态管理
│   │   ├── nav.js                  # 全站顶栏导航（§1–§4）、主题按钮与移动端菜单注入
│   │   ├── math.js                 # KaTeX 行内与块级公式自动渲染引导（动态内容调用 DSHMath.render）
│   │   ├── fourier-bg.js           # 首页「烨神」傅里叶级数绘制引擎（支持 N=12/60/600 切换）
│   │   ├── fourier-audio.js        # 智能双模傅里叶配乐播放器（MP3 探测 + Web Audio 泛音合成）
│   │   └── music-analyzer.js       # 通用音乐频谱分析引擎（对数语谱图 / FFT 寻峰 / 色度圆）
│   ├── vendor/
│   │   └── katex/                  # 本地化 KaTeX 公式引擎与 WOFF2 字体
│   ├── audio/                      # 主页 Google Flow 配乐存放目录 (fourier-{1,2,3}.mp3)
│   ├── data/
│   │   └── fourier-yeshen.json     # 「烨神」二字傅里叶系数数据（每字 600 项）
│   ├── blog/                       # 博文配图 (images/) 与内嵌视频 (videos/)
│   ├── video/                      # 视频 1080p 母带、480p/ 线上副本与 poster/ 封面
│   └── genshin/                    # 原神角色立绘素材
├── content/
│   └── index/                      # 自动生成的元数据索引 (blog.json, video.json)
├── scripts/                        # Python 站点维护与媒体处理脚本（4 个）
├── tests/                          # 针对维护脚本的 pytest 单元测试与回归测试
├── .gitattributes                  # 大文件存储说明（未启用 Git LFS）
├── pytest.ini                      # pytest 配置
└── requirements-dev.txt            # 开发测试依赖
```

---

## 本地预览

无需安装构建工具，在**仓库根目录**启动 Python 内置 HTTP 服务器即可完整预览：

```bash
python3 -m http.server 8080
```

常用访问地址：

- **首页**：<http://localhost:8080/>（可通过 `?theme=light` 或 `?theme=dark` 预览指定主题）
- **文章**：<http://localhost:8080/pages/blog/index.html>
- **笔记**：<http://localhost:8080/pages/notes/index.html>
- **作品**：<http://localhost:8080/projects/index.html>（音乐频谱分析台：<http://localhost:8080/projects/music-analyzer/index.html>）
- **玩乐**：<http://localhost:8080/pages/play/index.html>

> **提示**：全站统一使用以 `/` 开头的根相对路径（如 `/assets/site/base.css`、`/assets/js/nav.js`），请务必在仓库根目录启动本地静态服务器，不要直接通过 `file://` 双击打开单个 HTML 文件。

---

## 维护脚本与单元测试

`scripts/` 目录提供 4 个 Python 维护工具，均通过脚本位置自动锚定仓库根目录，可在任意工作目录下执行：

### 1. 生成内容索引与文章列表页

```bash
python3 scripts/generate_content_index.py
```

- 扫描 `pages/blog/` 下的 HTML 文章与 `assets/video/` 下的 `.mp4` 母带，幂等更新 `content/index/blog.json`、`content/index/video.json` 与 `pages/blog/index.html`（`assets/site/generated-list-pages.css` 仅在缺失时生成兜底文件，不会覆盖现有手写样式）。
- **`pages/video/index.html` 不参与自动生成**：该页为手工维护的封面网格点播页，脚本仅维护 `video.json` 数据索引。
- 如需自定义列表展示标题，可在脚本顶部的 `BLOG_TITLE_OVERRIDES` / `VIDEO_TITLE_OVERRIDES` 中配置；若修改 `pages/blog/index.html` 的页面结构，需同步更新脚本内的渲染模板（由回归测试强制校验一致性）。

### 2. 编码视频线上副本与封面

```bash
python3 scripts/encode_video.py <源视频路径> <封面slug> [--crf 24]
```

- 依赖本机安装 `ffmpeg` 与 `ffprobe`（macOS 可通过 `brew install ffmpeg` 安装）。
- 自动识别手机竖屏拍摄旋转元数据，将源视频转码为短边 480p、约 `800–900kbps`、带 `+faststart` 的 H.264 副本输出至 `assets/video/480p/`，同时自动截取封面图保存至 `assets/video/poster/<slug>.jpg`，并在终端打印可直接粘贴到 `pages/video/videos.js` 的条目代码。

### 3. 抽取 HTML 内联样式

```bash
python3 scripts/extract_inline_css.py
```

- 扫描 HTML 中的 `<style>` 块，抽取为 `assets/site/pages/` 下的独立 `.css` 文件，并在 `</head>` 前自动补齐对 `base.css` 与页面级 CSS 的相对引用（当前全站内联 `<style>` 已抽取完毕，再次运行前建议配合 `git diff` 复核路径命名）。

### 4. 规范化媒体文件名

```bash
python3 scripts/normalize_filenames.py
```

- 对 `assets/blog/images`、`assets/blog/videos`、`assets/video`、`assets/genshin` 下的媒体文件执行命名规范化（ASCII 转小写并以 `-` 连接，保留中文字符），同时自动遍历仓库文本源码回写引用路径。

### 运行测试

`tests/` 下包含 22 个 `pytest` 单元测试与回归测试，覆盖标题提取、列表页模板幂等一致性、CSS 抽取、文件名回写、泛音列字号以及面试题数据校验：

```bash
pip install -r requirements-dev.txt
python3 -m pytest -q
```

### 大文件与存储说明

由于 GitHub Pages 直接从仓库文件树发布静态资源、无法将 Git LFS 指针还原为真实媒体文件，本仓库**未启用 Git LFS**（详见 `.gitattributes` 说明），所有视频与图片均作为普通 Git 对象存储：

- 新增视频集锦时，建议先用 `scripts/encode_video.py` 生成轻量 480p 副本供前端加载，避免直接引用高码率原片导致弱网播放卡顿或仓库体积快速膨胀。
- `projects/webgl-coursework/` 顶层与 `CM-WebGL/` 子目录下的两份 `bunny-5000.obj` 分别被两个版本的页面独立引用，均需保留。

---

## 联系方式

- **Author**：Luffy
- **Email**：[luffydanbulao@gmail.com](mailto:luffydanbulao@gmail.com)
