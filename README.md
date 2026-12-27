# Luffy's Space (`Luffy180910.github.io`)

这是一个零构建依赖的纯静态个人空间，视觉上遵循**古典数理专著（Monograph）**的秩序：
- 亮暗双主题：「夜读 **Night Study**」和「纸墨 **Paper & Ink**」；
- 零圆角、发丝细线；
- 本地化的 KaTeX 数学排版。

内容包括技术文章、数学与算法笔记、量化面试题、WebGL 与声学交互作品，以及游戏视频和生活记录。站点由 GitHub Pages 直接托管。

- **主域名**：<https://luffy-d.me/>
- **GitHub Pages**：<https://luffy180910.github.io/>

> 给智能体与协作者：开发约定、目录规则和“新增内容要改哪些文件”都写在 [`AGENTS.md`](AGENTS.md) 里，并由 `tests/` 自动校验。本文件只做面向读者的介绍。

## 站点板块

全站分为「§1 文章 / §2 笔记 / §3 作品 / §4 玩乐」四组入口。首页 `index.html` 上方是交互傅里叶图（用旋转圆写「烨神」）和配乐台，下方是四个板块的入口。

| 板块 | 路径 | 内容 |
| --- | --- | --- |
| **文章** | `pages/blog/` | 随笔、技术译文与古文收藏 |
| **笔记** | `pages/notes/` | 下面三个专题的聚合页 |
| ↳ §2.A 数学 | `pages/mathematics/` | RSA、博弈论、最优停止、复基底分形 |
| ↳ §2.B 算法 | `pages/algorithm/` | Boids 群体模型（含交互实验页）与 TSP 模拟退火 |
| ↳ §2.C 面试题 | `pages/hots/` | 量化面试题手记，改编自《Heard on the Street》，有逐条提示、参考解析和点评 |
| **作品** | `projects/` | 傅里叶声学频谱分析台；积雪与滚雪球（一维高度场模拟）；WebGL 三维渲染与物理模拟（基础版、进阶版） |
| **玩乐** | `pages/play/` | LoL 集锦画廊、原神立绘、德州概率实验室 |

非负矩阵读书笔记（`pages/mathematics/Nonnegative-Matrices/`）和日常记录（`pages/blog/daily.html`）是有意隐藏的页面：它们带 `noindex`，不进入目录。

### WebGL 作品的按键

`projects/webgl-coursework/` 是 Visual Computing 课程作业，有两个版本，页面右下角可以互相切换。

- **基础版（`WebGL.html`）**：用 Three.js 和 `OBJLoader` 渲染立方体与 Stanford Bunny。
  - 立方体：`F` 面 · `E` 线框 · `V` 顶点 · `T` 光照下的骰子贴图
  - Bunny：`B` 面 · `N` 线框 · `M` 顶点
  - 旋转：`X` / `Y` / `Z`
  - 相机平移：`W` `S` `A` `D` 和 `↑` `↓`
  - 相机环绕：`I` `K` `J` `L`
- **进阶版（`CM-WebGL/WebGL-Coursework.html`）**：加入 `dat.gui` 参数面板和 `cannon-es` 刚体物理，可以模拟掷骰子。

## 技术要点

- **零构建**：全部页面都是手写的原生 HTML / CSS / JavaScript。仓库根目录就是站点根目录，推送到 `main` 即上线。
- **双主题**：
  - 暗色是 `assets/site/base.css`，亮色是 `base-light.css`；第一次访问跟随系统，手动切换后记住选择。
  - `assets/js/theme.js` 在首屏渲染前切换样式表，用户的选择存在 `localStorage`（`dsh-theme`）里，也可以用 `?theme=light|dark` 强制指定。
  - 两份样式表共享同一套字号和版面变量，切换主题只换颜色，不会让版面移动。
- **泛音列字号**：所有字号都是同一基频 `--f` 的整数倍（`--partial-4` 到 `--partial-32`），正文是第 8 泛音。西文用 Computer Modern（复用 KaTeX 字体），中文回落到宋体。
- **目录插图**：目录页的每个条目都有一张图，多数由 `scripts/generate_figures.py` 按该页内容算出来（RSA 是模 33 的立方映射，Radix 是双龙分形），颜色跟随主题。
- **统一导航**：所有页面都引入 `assets/js/nav.js`，它会注入顶栏、主题按钮和移动端菜单，并高亮当前所在的板块。
- **首页 FIG. 1**：`fourier-bg.js` 读取「烨神」二字的傅里叶系数，用旋转圆实时绘制，可以在 `N = 12 / 60 / 600` 之间切换。`fourier-audio.js` 优先播放 `assets/audio/` 下的配乐；没有配乐文件时，退回 Web Audio 合成。
- **弱网友好**：
  - KaTeX、Three.js 等依赖都放在仓库本地，不走外部 CDN。
  - 视频画廊点击后才加载 480p 副本；1080p 母带留在 `assets/video/`，不直接对外提供。

## 本地预览

在**仓库根目录**启动静态服务器：

```bash
python3 -m http.server 8080
```

然后打开 <http://localhost:8080/>，加上 `?theme=light` 可以预览亮色主题。全站使用以 `/` 开头的根相对路径，所以不能用 `file://` 直接打开单个 HTML 文件。

## 维护脚本与测试

| 命令 | 作用 |
| --- | --- |
| `python3 scripts/generate_content_index.py` | 重新生成 `content/index/*.json` 和文章列表页 `pages/blog/index.html` |
| `python3 scripts/encode_video.py <源视频> <slug>` | 生成 480p 网页副本和封面（需要 ffmpeg），并打印可以粘贴进 `videos.js` 的条目 |
| `python3 scripts/normalize_filenames.py` | 规范化 `assets/` 下的媒体文件名，同时改写所有引用 |
| `python3 -m pytest -q` | 运行全部测试（先执行 `pip install -r requirements-dev.txt`） |

测试会检查以下几项：
- 所有内部链接和资源都指向真实存在的文件；
- 页面骨架和样式表命名合规；
- 首页与索引页上的计数和实际内容一致；
- 两套主题的共享区块保持一致；
- 生成器的输出没有被手动改动。

GitHub Actions 会在每次推送和 PR 时运行这些测试（`.github/workflows/test.yml`）。

本仓库**没有启用 Git LFS**，因为 GitHub Pages 无法还原 LFS 指针（详见 `.gitattributes`）。提交的每个媒体文件都会永久留在历史里，所以视频和大图请先压缩再提交。

## 联系方式

- **Author**：Luffy
- **Email**：[luffydanbulao@gmail.com](mailto:luffydanbulao@gmail.com)
