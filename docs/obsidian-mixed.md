# Obsidian Interactive Markdown（交互式混合导出）

这是本 fork 新增的导出模式（v1.5.0，基于上游 1.4.0）。一句话：**正文还是可编辑的 Markdown，卡片变成能继续点击的独立 HTML 文件**，导出后直接写进你的 Obsidian 知识库。

原有的 **Obsidian** 模式会把每张卡片压成"一张图片 + 折叠文字"；这个模式把卡片原样交还给 Obsidian，滑块能拖、开关能拨、表单能填。

## 一、和现有格式的区别

| 格式 | 正文 | 卡片 | 需要插件 | 适合 |
| --- | --- | --- | --- | --- |
| Markdown 文本 | Markdown | 只有文字 | 否 | 复制粘贴、轻量笔记 |
| Markdown 压缩包 | Markdown | 卡片图片 + 折叠文字 | 否 | 归档、留证 |
| HTML 网页 | 整篇 HTML | 可交互（在同一页里） | 否 | 阅读、分享 |
| Obsidian | Markdown | 卡片图片 + 折叠文字 | 否 | 纯文本知识库 |
| **Obsidian 交互式 Markdown** | **Markdown** | **每张卡片一个 `.html`，嵌入正文** | **是（Embed HTML）** | **在 Obsidian 里继续用卡片** |

## 二、安装

1. **装扩展**：`chrome://extensions` → 打开"开发者模式" → "加载已解压的扩展程序" → 选本仓库的 `extension/` 目录。
2. **装 Obsidian 插件**：设置 → 第三方插件 → 社区插件市场 → 搜索并安装 **Embed HTML**（用于在笔记里渲染 `.html` 文件），然后启用它。
   - 该插件负责把 `.html` 文件放进笔记中的 iframe 里显示；不装它，嵌入位置只会显示一行链接文字。
3. **选笔记文件夹**：第一次用这个模式（或原有的 Obsidian 模式）时点「保存」，会打开一个页面让你选择知识库里的文件夹，Chrome 只问一次权限。之后可以在 设置 → Obsidian → 笔记文件夹 里更换。

> 建议在 设置 → Markdown 内容 里把 **Made for** 选成 *Obsidian*，这样 ChatGPT 写在回答里的 HTML（`<details>`、`<svg>` 小图）会保留下来而不是被转成纯文本。

## 三、使用

### 整篇导出（或只导出勾选的消息）

1. 在 ChatGPT 对话页点输入框旁的「选择」按钮打开侧边栏（或在工具栏弹窗里操作）。
2. 格式下拉里选 **Obsidian 交互式 Markdown**（选项显示为 *Obsidian 混合*）。选择会被记住。
3. 需要的话勾选部分消息（支持"只选提问 / 只选回答 / 反选 / 清空"）。
4. 点「保存」写入知识库；点「打开」用 Obsidian 打开刚写入的笔记。

导出时侧边栏状态行会显示"正在把交互卡片写成 HTML 文件…"，完成后显示笔记路径。

### 单独导出一张卡片

消息行右侧的 **「N 张卡片」** 徽章是可以点的：点开后会列出这条回答里的每张卡片，点任意一行即把那一张卡片保存为一个独立的 `.html` 文件（走浏览器下载目录）。适合只想要某个计算器/图表的场合——这个文件和整篇导出里的卡片文件完全相同。

## 四、导出后的文件结构

```
<笔记文件夹>/<对话标题>/
├── <对话标题>.md                 ← 笔记本体，纯 Markdown
├── assets/
│   ├── card-<消息id>-1.html      ← 第 1 张可交互卡片（独立可运行）
│   ├── card-<消息id>-2.html
│   ├── card-<消息id>-3.svg       ← 无交互但有矢量来源的卡片：静态 SVG
│   ├── card-<消息id>-4.png       ← 其余静态卡片：PNG 快照
│   ├── image-….png               ← 回答里的原图、搜索图、地图
│   └── …
└── files/                        ← 代码解释器产出的附件、CSV 等
```

笔记里卡片原来的位置是一行嵌入：

```markdown
## ChatGPT

这是解释文字，仍然是 Markdown 表格、公式、链接：

| 期数 | 月供 |
| --- | ---: |
| 10 年 | 1215 |

![[assets/card-abc123-1.html]]

后面接着的文字也照旧。
```

`![[assets/card-….html]]` 用的是 Obsidian 的 wikilink 后缀匹配：**只要笔记和 `assets/` 目录一起移动**（整个对话文件夹改名、挪到别的子目录），引用依然有效，不需要改任何路径。

## 五、哪些卡片会变成 HTML，哪些不会

| 卡片 | 导出结果 | 说明 |
| --- | --- | --- |
| 有控件的卡片（标签页、滑块、开关、按钮、表单、下拉、日期…） | `assets/card-….html` | 程序完整写入文件，可继续交互 |
| 无控件的图卡（图表、示意图、图文列表） | `.svg` 或 `.png` 静态图 + 折叠文字 | 图文列表优先转成可编辑的 Markdown 表格 |
| 有矢量来源的（图表、`<svg>` 绘制的示意图） | `.svg` | 放大不糊，可被 Obsidian 正常显示 |
| DOM 布局类、无矢量来源的 | `.png` | 沿用扩展原有的卡片快照 |
| 程序渲染失败 / 不是可运行程序 | 静态图 + 文字 + 降级说明 + 原对话链接 | 正文里以 `> ⚠ …` 标出原因，不会静默丢内容 |

判定依据是卡片渲染出的静态 HTML 里是否存在真正的控件标记（`<button>`、`<input>`、`<select>`、`<textarea>`、`data-on`、`data-form`、`role="button"`/`"tab"`/`"checkbox"`/`"radio"` 等），而不是靠卡片标题猜测。注意：静态树里还没有事件编号，所以分段选择（segmented control）和按钮只能靠 `<button>` 标签识别——1.5.1 之前漏了这一条，只带这类按键的卡片会被误判为图卡而变成静态图。

## 六、局限

- **必须装 Embed HTML 插件**。不装时嵌入位置只显示一个文件链接，点击可以单独打开卡片页（功能不丢，只是不在笔记里内联）。
- **每个卡片文件约 200–250 KB**：为了"单个文件独立可运行"（需求即如此），渲染器 `dil-render.js`、卡片样式和数据都内联在文件里。卡片多时知识库会变大；如果更在意体积，用原有的 Obsidian 模式（图片方案）。
- **AppBlock（嵌入应用）仍是链接**，不会内联成嵌入：上游把它写成 `ui/appblock-….html` 并在正文留链接，这里保持不变。
- **深色主题**：卡片本身按 ChatGPT 的浅色绘制，卡片页固定浅色背景，与 Obsidian 深色主题并排时会是一块浅色卡片。
- **纯本地**：导出不发起任何网络请求，不读取登录凭据，不在页面之外保存对话内容（与上游一致）。

## 七、排错

| 现象 | 原因 / 处理 |
| --- | --- |
| 嵌入位置只有一行 `assets/card-….html` 文字 | 没装或没启用 **Embed HTML** 插件；启用后重新打开笔记 |
| 嵌入框是空白的 | 在 Obsidian 里右键该链接 → 在系统浏览器打开，或直接双击文件用 Chrome 打开 `assets/card-….html`。文件底部会给出 `dil:error` 的具体报错；把该文件发出来即可定位 |
| 卡片显示但样式错乱 | 浏览器把页面宽度压得过窄；把 Obsidian 阅读宽度调宽，或单独打开 HTML 文件查看 |
| 提示"混合导出模块未加载" | 扩展升级后没重载：`chrome://extensions` → 本扩展 → 重新加载 |
| 点保存没有写文件，而是下载了一个 zip | 说明 Obsidian 写入模块不可用（例如脱离扩展单独注入面板时）。zip 里是同样的笔记和 `assets/`，解压到笔记文件夹即可 |
| 移动笔记后嵌入失效 | 只移动了 `.md` 而没带上 `assets/`。两者必须保持同级 |

## 八、验证

```bash
npm install
node --test tests/obsidian-mixed.test.cjs   # 单元 + 端到端（jsdom，含"卡片文件独立运行、滑块真的改变数值"）
npm test                                    # 全量（本机并发跑时 html-cards 的 5ms 计时用例可能偶发超时，单独跑可通过）
node scripts/mixed-check.cjs                # 真 Chrome：加载扩展、侧边栏出现新格式、卡片文件从磁盘打开并交互，产出截图
```

`scripts/mixed-check.cjs` 的产物在 `tmp/mixed-check/`：`card-b-1.html`（卡片文件本身）、`conversation.md`（笔记）、`card-file.png`、`sidebar-kinds.png`。

## 九、实现位置（给后来改代码的人）

- `extension/obsidian-mixed.js`：新模式的全部逻辑。`cardPage()` 生成单卡片 HTML；`build()` 把正文里的卡片占位符换成 `![[assets/…html]]` 并产出文件；`isInteractive()` 判定控件；`figureOf()` 决定 SVG/PNG。
- `extension/fast-content.js`：`mixedSegments()`（正文里卡片位置的取舍）、`runMixed()`（导出 + 写入知识库，缺少写入模块时降级为 ZIP）、`pickCard()` / `exportCard()`（单卡片导出）、格式菜单与侧边栏接线。
- `extension/settings.js`、`extension/ui-kit.js`：新格式登记（图标 `layers`、扩展名 `.md`）。
- `extension/locales/*.js`：十种语言的文案（`kind.mixed.*`、`mixed.*`、`status.mixed*`）。
- 复用而非重写：卡片的交互完全交给 `extension/dil-render.js` 的 `mountLive()` —— 与 HTML 网页导出同一套运行时、同一份卡片标记，没有第二套交互实现。