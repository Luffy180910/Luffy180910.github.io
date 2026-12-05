# Luffy's Space (`Luffy180910.github.io`)

一个零构建依赖的纯静态个人主页项目，采用统一的暗色赛博朋克（Cyberpunk）视觉风格，涵盖技术博客、算法与数学专题、3D WebGL 演示、游戏集锦与生活记录等内容，由 GitHub Pages 直接托管。

- **主域名**：<https://luffy-d.me/>
- **GitHub Pages**：<https://luffy180910.github.io/>

---

## 站点板块

| 板块 | 路径 | 内容简介 |
| --- | --- | --- |
| **首页** | `index.html` | 站点门户：按「文章 / 笔记 / 作品 / 玩乐」四组入口导航（`pages/home/index.html` 仅作为旧链接的 noindex 跳转壳保留） |
| **博客** | `pages/blog/` | 随笔、技术文章与交互页面（汉诺塔求解器、数独游戏、黄金分割螺旋、基数变换、辛普森悖论、弗洛伊德纪念文、日常游记等 12 篇） |
| **视频** | `pages/video/index.html` | League of Legends 精彩集锦视频画廊 |
| **算法** | `pages/algorithm/` | 群体智能与最优化可视化：Boids 鸟群模型（含独立演示页）与 2D/3D TSP 模拟退火 |
| **数学** | `pages/mathematics/` | RSA 加密算法、博弈论基础、苏格拉底的麦穗（最优停止问题）、非负矩阵（Perron-Frobenius 理论与矩阵博弈） |
| **笔记** | `pages/notes/index.html` | 数学与算法两个目录的聚合索引页 |
| **玩乐** | `pages/play/index.html` | 视频、原神与德州的聚合索引页 |
| **原神** | `pages/genshin/index.html` | 原神角色立绘画廊（支持图片懒加载） |
| **德州** | `pages/texas/index.html` | 德州扑克对局记录与战绩统计面板（入口在「玩乐」下） |
| **WebGL** | `projects/webgl-coursework/` | 基于 Three.js 的 3D 模型渲染与交互课程项目，包含基础版 `WebGL.html` 与集成 `cannon-es` 物理引擎的进阶版 `CM-WebGL/WebGL-Coursework.html`（页面右下角可互相切换） |

---

## 技术架构

- **纯静态零构建**：全部页面由原生 HTML / CSS / JavaScript 编写，无打包器或静态站点生成器依赖，仓库根目录即站点根目录，推送至 `main` 分支即可上线。
- **赛博朋克设计系统**：`assets/site/base.css` 基于 CSS 自定义属性统一定义暗色背景色阶、霓虹强调色、发光阴影、背景网格与扫描线视觉层，并提供响应式容器、卡片网格与按钮组件；各页面的独立样式拆分存放在 `assets/site/pages/` 下。
- **客户端动态导航**：全站页面统一引入 `assets/js/nav.js`，在浏览器端自动注入固定顶栏 `#cyber-nav` 与移动端（`<= 768px`）全屏汉堡菜单，并根据 `window.location.pathname` 最长前缀匹配高亮当前所属板块。
- **傅里叶字纹背景**：首页用 `assets/js/fourier-bg.js` 把「烨神」二字的傅里叶系数（`assets/data/fourier-yeshen.json`，每字 600 项，由 `code/Fourier` 的 Manim 工程导出）还原成旋转向量笔迹，作为一层极淡的底纹缓慢重绘。颜色取自 CSS 变量随主题变化；`prefers-reduced-motion` 时只静态成图一次，不跑动画。
- **静态资源本地化**：绝大多数脚本与三维模型（如 jQuery、Three.js、`OBJLoader`、`bunny-5000.obj`）均随仓库本地托管，仅进阶版 WebGL 演示页通过 ES Module 按需加载 `cannon-es` 物理引擎。

---

## 目录结构

```text
.
├── index.html                  # 真实首页（站点根即首页，无跳转）
├── CNAME                       # 自定义域名配置 (luffy-d.me)
├── favicon.ico                 # 全站图标
├── pages/                      # 核心内容页面
│   ├── home/                   # 首页
│   ├── blog/                   # 博客列表页与各篇博文/交互小应用
│   ├── video/                  # 视频画廊页
│   ├── algorithm/              # 算法可视化与 Boids 演示页
│   ├── mathematics/            # 数学专题笔记
│   ├── genshin/                # 原神画廊页
│   └── texas/                  # 德州战绩统计页
├── projects/
│   └── webgl-coursework/       # WebGL 3D 模型渲染与物理模拟项目（双版本）
├── assets/
│   ├── site/
│   │   ├── base.css            # 全站赛博朋克基础样式系统
│   │   ├── generated-list-pages.css  # 博客/视频列表页样式
│   │   ├── pages/              # 按页面拆分的独立样式表
│   │   └── media/              # 站点 Logo 等公共媒体资源
│   ├── js/
│   │   ├── nav.js              # 全站顶部导航与移动端菜单注入脚本
│   │   ├── golden-ratio-*.js   # 黄金分割专题交互脚本
│   │   └── vendor/             # 本地第三方脚本 (jquery.min.js)
│   ├── css/                    # 专题附加样式 (golden-ratio.css)
│   ├── blog/                   # 博客配图 (images/) 与视频 (videos/)
│   ├── video/                  # 视频画廊 MP4 素材
│   └── genshin/                # 原神立绘图片素材
├── content/
│   └── index/                  # 自动生成的博客与视频元数据索引 (blog.json, video.json)
├── scripts/                    # Python 站点维护与重构脚本
├── tests/                      # 针对维护脚本的 pytest 单元测试
├── docs/                       # 仓库检查与维护文档
├── pytest.ini                  # pytest 配置
└── requirements-dev.txt        # 开发与测试依赖
```

---

## 本地预览

无需安装构建工具，使用 Python 内置 HTTP 服务器即可在本地完整预览：

```bash
python3 -m http.server 8080
```

启动后在浏览器访问：

- **站点根入口**：<http://localhost:8080/>
- **首页**：<http://localhost:8080/>
- **博客**：<http://localhost:8080/pages/blog/index.html>
- **视频**：<http://localhost:8080/pages/video/index.html>
- **算法**：<http://localhost:8080/pages/algorithm/index.html>
- **数学**：<http://localhost:8080/pages/mathematics/index.html>
- **原神**：<http://localhost:8080/pages/genshin/index.html>
- **德州**：<http://localhost:8080/pages/texas/index.html>
- **WebGL**：<http://localhost:8080/projects/webgl-coursework/WebGL.html>

> **提示**：由于全站大量使用以 `/` 开头的根相对路径（如 `/assets/site/base.css`、`/assets/js/nav.js`），请务必在**仓库根目录**启动本地静态服务器，不要直接双击打开单个 HTML 文件。

---

## 维护脚本与单元测试

`scripts/` 目录提供了 3 个 Python 维护脚本（均基于仓库根目录自动定位路径，可在任意工作目录下调用）：

### 1. 生成内容索引与博客列表页

```bash
python3 scripts/generate_content_index.py
```

- 自动扫描 `pages/blog/` 下的 HTML 文章与 `assets/video/` 下的 `.mp4` 视频。
- 更新 `content/index/blog.json` 与 `content/index/video.json`，并幂等地重新生成 `pages/blog/index.html`（手写的 `assets/site/generated-list-pages.css` 仅在缺失时创建兜底文件，不会被覆盖）。
- **`pages/video/index.html` 不参与生成**：它是手工维护的封面网格画廊，由 `pages/video/videos.js` + `assets/site/video-gallery.css` 驱动。脚本只负责维护它的数据 `video.json`，不会覆盖页面本身。
- 如需自定义某篇文章或视频的展示标题，可在脚本顶部的 `BLOG_TITLE_OVERRIDES` / `VIDEO_TITLE_OVERRIDES` 中配置；如需调整博客列表页的 HTML 结构，请同步修改脚本内的渲染模板（有回归测试保证两者一致）。

### 2. 抽取 HTML 内联样式

```bash
python3 scripts/extract_inline_css.py
```

- 扫描 HTML 中的 `<style>` 块，抽取为 `assets/site/pages/` 下的独立 `.css` 文件，并在 `</head>` 前自动插入对 `base.css` 与页面级 CSS 的相对引用。

### 3. 规范化媒体文件名

```bash
python3 scripts/normalize_filenames.py
```

- 对 `assets/blog/images`、`assets/blog/videos`、`assets/video`、`assets/genshin` 下的媒体文件名进行规范化（ASCII 字符转小写并用 `-` 连接，保留中文字符），同时自动遍历仓库内的文本代码文件回写引用路径。

### 运行测试

维护脚本配套有完整的 `pytest` 单元测试与回归测试（位于 `tests/`）：

```bash
pip install -r requirements-dev.txt
python3 -m pytest
```

---

## 联系方式

- **Author**：Luffy
- **Email**：[luffydanbulao@gmail.com](mailto:luffydanbulao@gmail.com)
