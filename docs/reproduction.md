# 调试、测试与发布

`main` 是可构建的源代码，`gh-pages` 是 [学习网站](https://sameliya.github.io/hiyori-nihongo/) 的发布分支。两个分支分开更新。日常开发只需要克隆默认分支。项目使用 Node.js 22.13 及以上版本，依赖由 npm 锁文件固定。

## 从干净目录复核

```powershell
git clone --depth 1 https://github.com/Sameliya/hiyori-nihongo.git
cd hiyori-nihongo
npm ci
npx playwright install chromium webkit
npm run check:phone
npm start
```

打开 [127.0.0.1:5188](http://127.0.0.1:5188/)。如果端口被占用，在启动前设置 `$env:HIYORI_PORT='5189'` 并按新地址访问。不同端口的浏览器存档相互独立。只调界面时可用 `npm run dev` 启动 Vite。

`npm run check` 依次审计课程和词典、运行单元测试、执行类型检查和构建、校验映射、运行 [Playwright 核心回归](../tests/core)、核对考试时钟和网络传输。N1 听解读取 FFmpeg 媒体信息，用 Playwright 虚拟时钟验证分场和计时。测试不需要付费模型账户。浏览器测试用模拟音源、临时服务和独立上下文。旧界面的选择器保留在 `tests/roles`，仅用于匹配的历史版本。

- `npm run test:clean` 在已有一次构建后运行。它会在临时目录重新安装依赖、构建并启动应用，逐项比对发布文件。
- `npm run test:network` 检查首次打开、继续学习、单词音频分片和样式改动后的缓存复用。
- `npm run audit:delivery` 会运行[练习与试卷查重](../scripts/audit-practice.mjs)。有现成的 `dist/` 时也可单跑 `node scripts/audit-practice.mjs`。取 100 课的正文、主语法和单词例句、小测，以及第二季短稿、举证小问、句式例句和长读对读题，对照三套 N1 整卷、六套短卷的材料、题干与选项。听解比对文字稿。把全半角和字母大小写归一，去除标点、空白等非字母数字字符。分字段检查连续 20 个字符是否相同，另查打乱后完全相同的整组选项。命中时会列出题号，供编辑判断是否提前泄题。这是内容复用预警，不能认定等义改写、考点难度或正式考试效度。
- `npm run test:screens` 需要本地服务。另开终端，设置 `$env:HIYORI_PORT='5188'` 后运行。截图默认保存在 `docs/rework/screens`。
- 浏览器用例报告和本地测量数据不随源码提交。生产包存放在 `dist`，临时构建材料在 `.scratch`。可先运行 `node scripts/clean-build.mjs` 查看清单，再运行 `npm run clean:build` 清理可验证的重复文件。

## 手机端验收

`npm run check:phone` 给本次测试进程设置手机触屏与无声模式，再顺序运行 `check` 与 `test:webkit`。单独运行的项目浏览器测试也默认无声。即使未设置环境变量或值拼错，也不会启用原生媒体。测试不更改设备音量。测试页在导航前安装[无声适配](../scripts/quiet-media.mjs)，禁用麦克风、系统朗读和实时音频上下文，不调用原生播放器。测试仍读取真实文件及媒体元数据，以模拟事件检查进度和界面。专门验证麦克风与原生回放的用例会跳过。模拟事件不构造已播放区间。

单独复核下面的场景时，另开终端，地址指向 `npm start` 已启动的本地端口。PowerShell 使用以下环境设置。

```powershell
$env:HIYORI_MOBILE='1'
$env:HIYORI_QUIET='1'
$env:HIYORI_PORT='5188'
```

macOS 和 Linux 可在同一个终端执行 `export HIYORI_MOBILE=1 HIYORI_QUIET=1 HIYORI_PORT=5188`。再按任务选用命令。

| 命令 | 检查内容 |
| --- | --- |
| `npm run test:first-station -- --audit` | 空白手帐选零基础，完成第 0 站、首站三步、断网重开、隔日测和七日测。加 `--webkit` 可在另一浏览器复核。可设 `SCREEN_DIR` 保存压缩截图。只记录脚本操作耗时 |
| `npm run test:stations` 和 `npm run test:stations -- --webkit` | 用五种状态轮换覆盖 100 站，逐站核对手帐、课程、委托与路线的名称、步骤和印章。另有 `--fixture-only` 只验状态 |
| `npm run test:route` | 手机从第一站新知到第 100 站小测，练习过程中不直接改存档。完成全部章节，检验收藏与重开。加 `-- --opening` 可只跑前 11 站 |
| `npm run test:story` 和 `npm run test:story -- --width=320` | 390 和 320 像素宽度分别走互补分支。初始空存档，100 站、17 封信、到访章、封底和全部照片。沿途可看日文，不能据此认定听力能力 |
| `npm run test:journey` | 独立存档下载后断网，练完假名和百课。按词、字、语法和假名逐张核对备份，用到期时间与知识点去重核对复习页，最后在另一浏览器环境里离线恢复 |
| `npm run test:editorial` 与 `npm run test:editorial -- --webkit` | 在 320 像素 Chromium 和 390 像素 WebKit 上从空档下载文字课件，断网完成 8 期 160 份稿件与 10 组对读，核对过半回信、终刊、引文、辅助记录和 150 个阅读复习项 |
| `npm run test:weeks` 和 `npm run test:weeks -- --compact --webkit` | 分周下载，断网后通过触屏答完 196 题，模拟 28 次听力结束，展开课件解释，重开检查 14 枚章及复习卡。可用 `SCREEN_DIR` 指定压缩截图位置 |
| `npm run test:duties -- --compact` | 17 班留言和书面判断，测试时钟跨过 24 小时，在离线状态完成回电。无声模式的结束事件只验证流程 |
| `npm run test:gestures` | 手机端点按、拖动、缩放与旋转方向 |
| `node --import tsx scripts/measure-profile.ts --complete` | 合成大存档、四倍 CPU 降速、离线操作和换设备恢复。与 `--boundary` 分开运行 |
| `npm run test:a11y` 和 `npm run test:screens` | 320 与 390 像素宽度的无障碍扫描、内容与布局检查。截图使用压缩 JPEG |
| `npm run test:contrast` | 在两个手机尺寸分别对浅灰字和黑字做对照，再取样实际纸纹背景。只在测试截图期间暂时隐藏文字填色，不改应用样式。结果在 `docs/rework/contrast/contrast.json` |
| `node scripts/check-pages.mjs http://127.0.0.1:5188/` | 从手帐进入首站，再查词、做专项、核对设置，最后断网重开。明确传入本地回环地址，避免访问已发布的网站 |
| `npm run test:pages -- http://127.0.0.1:5188/` | 本地站点的冷启动传输量，使用独立浏览器环境 |
| `npm run make:mobile` | 打包已完成构建的静态站点。压缩包以 `index.html` 为入口，保留相对资源。重新解压后核对每个文件 |
| `npm run test:mobile-package` | 读回 ZIP 并核对摘要。仅用解出的站点文件在本机随机端口的 `/study/letters/` 启动，安装服务线程，下载第一周，断网答题并重开地图和纪念章，连点交卷后检查只有一份成绩。结束后服务自动退出 |

原生连续听解测试单独维护，依赖真实播放时钟，默认会在创建浏览器前停止。只有在获准使用播放设备的独立测试环境中，才可显式设置 `HIYORI_QUIET=0` 复核原生媒体。普通手机验收不包含这一步。手机视口模拟无法替代触屏设备、系统读屏器或安装包审核。

### 只走前两章

在已启动的本机回环服务和上面的手机无声环境下，运行 `npm run test:story -- --opening --width=320` 或 `--width=390`。两种宽度走不同的路线。脚本会从博多经过云仙，完成 11 站、6 次交接和两封回信，核对饭菜和路程的剧情回忆，重新载入后再比对进度。看稿走完不应多出任何成绩单或听力首听印。

声音处理和 N1 三套计时录音的离线复核见[声音与配音](voice.md)。打包验证用 `npm run make:mobile` 和 `npm run test:mobile-package`。解压后的站点在独立子目录中运行，不依赖源码服务器。本地报告见[手机验收记录](mobile-verification.md)。

## 用 Source Map 排查问题

[映射清单](../sourcemaps/manifest.json)记录每份生产文件及其映射的 SHA-256、源文件数和映射位置数。仓库内的 `sourcemaps/` 是与发布文件配套的调试快照。构建时会在 `dist/` 的脚本或样式旁写入对应的 `.map`。

- [Vite 配置](../vite.config.ts)生成隐藏式 JavaScript 映射，[后处理脚本](../scripts/source-maps.mjs)校正路径并生成样式、假名笔画和服务线程映射。内嵌的原文可以直接显示在调试器中。
- `npm start` 在本机为有映射的资源发送 `SourceMap` 响应头。开启浏览器开发者工具的 JavaScript 与 CSS 源映射，再刷新页面。如果旧离线缓存保留了之前的响应，可使用新的浏览器配置文件检查。
- 复核网站问题时先比对文件名与清单中的散列。GitHub Pages 和分发包只包含运行文件。如需加载线上同版的映射，可在本地打开对应版本并使用浏览器调试器。
- `npm run audit:maps` 验证生成文件、源文件内容、映射位置和签入快照。变更了运行文件后，先 `npm run build`，再 `npm run maps:sync` 和 `npm run check:phone`，将更新后的 `sourcemaps/` 与源码一起提交。

## 本地 AI 转发

[serve.mjs](../scripts/serve.mjs)仅监听回环地址。[relay.mjs](../scripts/relay.mjs)处理来自本机应用同源页面的 `POST /__hiyori/chat`，核对目标地址和消息结构，流式返回上游响应。转发程序不存储密钥和会话。浏览器上的保存与导出行为见[用户说明](../README.md#备份与模型)。

要测试本地模型，请先启动自己的模型服务，再从 `npm start` 打开的应用进入「工具 → 设置与 AI」，选择预设并填写实际模型名。Ollama 可使用 `http://127.0.0.1:11434/v1`。第三方服务使用受信任的 HTTPS 兼容入口。Vite 开发服务器与 GitHub Pages 都不运行这个转发器。无需真实密钥可运行 `node --test tests/relay.test.mjs` 检查转发协议。

## 维护者如何更新网站

发布前完成 `npm run check`，确认 [GitHub Pages 的发布来源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)为 `gh-pages` 的根目录。下面的独立目录仅用于正式仓库发布。其他仓库请使用自己的部署配置。

```powershell
# 仅在首次创建发布工作目录时执行
git clone --branch gh-pages --single-branch --depth 1 https://github.com/Sameliya/hiyori-nihongo.git sites/github-hiyori-nihongo

# 后续每次发布
git -C sites/github-hiyori-nihongo pull --ff-only
npm run audit:delivery
node scripts/stage-pages.mjs
npm run stage:pages
git -C sites/github-hiyori-nihongo diff --cached --stat
```

[发布脚本](../scripts/stage-pages.mjs)会检查目标仓库、分支、工作区和发布清单。第一遍只显示计划，`stage:pages` 才将运行文件写到独立目录并暂存。没有差异时无需提交。确认差异符合预期后，在该目录提交并推送。

```powershell
git -C sites/github-hiyori-nihongo commit -m "更新日和日语学习网站"
git -C sites/github-hiyori-nihongo push origin gh-pages
```

待 GitHub Pages 构建成功后，用全新浏览器上下文打开网站，核对入口脚本、首屏课程与语音。若要回退，先在发布分支用 `git revert` 撤销出错的发布提交，再按相同方式推送。学习进度只存于各用户的浏览器中，切换发布分支不会上传进度。
