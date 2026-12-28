# 调试、测试与发布

`main` 是可构建的源代码，`gh-pages` 是 [学习网站](https://sameliya.github.io/hiyori-nihongo/) 的发布分支。两个分支分开更新。日常开发只需要克隆默认分支。项目使用 Node.js 22.13 及以上版本，依赖由 npm 锁文件固定。

## 从干净目录复核

```powershell
git clone --depth 1 https://github.com/Sameliya/hiyori-nihongo.git
cd hiyori-nihongo
npm ci
npx playwright install chromium
npm run check
npm start
```

打开 [127.0.0.1:5188](http://127.0.0.1:5188/)。如果端口被占用，在启动前设置 `$env:HIYORI_PORT='5189'` 并按新地址访问。不同端口的浏览器存档相互独立。只调界面时可用 `npm run dev` 启动 Vite。

`npm run check` 依次审计课程和词典、运行单元测试、执行类型检查和构建、校验映射、运行 [Playwright 核心回归](../tests/core)、核对考试时钟和网络传输。N1 听解读取 FFmpeg 媒体信息，用 Playwright 虚拟时钟验证分场和计时。测试不需要付费模型账户。浏览器测试用模拟音源、临时服务和独立上下文。旧界面的选择器保留在 `tests/roles`，仅用于匹配的历史版本。

- `npm run test:clean` 在已有一次构建后运行。它会在临时目录重新安装依赖、构建并启动应用，逐项比对发布文件。
- `npm run test:network` 检查首次打开、继续学习、单词音频分片和样式改动后的缓存复用。
- `npm run test:screens` 需要本地服务。另开终端，设置 `$env:HIYORI_PORT='5188'` 后运行。截图默认保存在 `docs/rework/screens`。
- 浏览器用例报告和本地测量数据不随源码提交。生产包存放在 `dist`，临时构建材料在 `.scratch`。可先运行 `node scripts/clean-build.mjs` 查看清单，再运行 `npm run clean:build` 清理可验证的重复文件。

## 用 Source Map 排查问题

[映射清单](../sourcemaps/manifest.json)记录每份生产文件及其映射的 SHA-256、源文件数和映射位置数。仓库内的 `sourcemaps/` 是与发布文件配套的调试快照。构建时会在 `dist/` 的脚本或样式旁写入对应的 `.map`。

- [Vite 配置](../vite.config.ts)生成隐藏式 JavaScript 映射，[后处理脚本](../scripts/source-maps.mjs)校正路径并生成样式、假名笔画和服务线程映射。内嵌的原文可以直接显示在调试器中。
- `npm start` 在本机为有映射的资源发送 `SourceMap` 响应头。开启浏览器开发者工具的 JavaScript 与 CSS 源映射，再刷新页面。如果旧离线缓存保留了之前的响应，可使用新的浏览器配置文件检查。
- 复核网站问题时先比对文件名与清单中的散列。GitHub Pages 和分发包只包含运行文件。如需加载线上同版的映射，可在本地打开对应版本并使用浏览器调试器。
- `npm run audit:maps` 验证生成文件、源文件内容、映射位置和签入快照。变更了运行文件后，先 `npm run build`，再 `npm run maps:sync` 和 `npm run check`，将更新后的 `sourcemaps/` 与源码一起提交。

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
