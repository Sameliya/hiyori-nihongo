# 日和日语

[打开学习地图](https://sameliya.github.io/hiyori-nihongo/)　·　[五十音](https://sameliya.github.io/hiyori-nihongo/#kana)　·　[音读工坊](https://sameliya.github.io/hiyori-nihongo/#sound-laws)　·　[同形异义](https://sameliya.github.io/hiyori-nihongo/#contrast)

百日主线是系统语法与精读实战骨架。100 课按 N5 到 N1 编排，含 1,337 个课内词条、100 个语法主题和 99 个不同的重点汉字。学满一百课之后，还需补充词汇、汉字、真实语速听力与大量阅读。模拟考均为原创练习，分数按分项答对比例换算，不能预测正式考试成绩。

<!-- development -->
**开发入口**　[从源码运行](#从源码运行) · [修改课程和语音](docs/authoring.md) · [编辑 Blender 场景](models/README.md) · [调试、测试与发布](docs/reproduction.md)

默认分支 `main` 包含可编辑的原始工程和已编译课件。[gh-pages](https://github.com/Sameliya/hiyori-nihongo/tree/gh-pages) 仅存放网站运行文件。修改源码后需要重新构建，提交到 `main` 不会直接更新学习网站。
<!-- end development -->

## 在电脑上打开

Windows 用户在项目根目录双击 **启动日和日语.cmd**。已有生产包时直接启动。若尚未构建，启动器会先安装依赖并构建。请使用 [Node.js](https://nodejs.org/) 22.13 及以上版本。需要下载依赖时须联网。

保留启动窗口。浏览器将打开[本机学习地图](http://127.0.0.1:5188/)。结束时在启动窗口按 Ctrl+C。用同一个浏览器、同一个地址打开即可接着学。浏览器的在线版和本地版分别保存进度。要在两者之间搬家，请用「备份与恢复」。

## 三分钟试走

| 时间 | 操作 |
| --- | --- |
| 前 30 秒 | 点「零基础，先学五十音」。选片假名、特殊拍、ッ，听「カップ」。切到「手写」看示范，在描红和盲写之间切换。 |
| 30 秒到 1 分钟 | 点「进入第 01 课」。到「听力听写」先写「わたしわりんです」，再写「わたしはりんです」，比较助词提示。 |
| 第 2 分钟 | 在地图的「课程目录」搜 95。进入「分级精读」，点「録音」听例句并放入生词本。点「看长句拆解」，把「考え直したのは」接到句末，找出被否定的理由。 |
| 第 3 分钟 | 在「工具」试音读工坊和同形异义表。搜「大丈夫」做快测。打开「模考」里的 N1 试卷，试音后用「自由练习」查看题目。点「保存并离开」即可保留作答。最后可在「工具 → 设置与 AI」测试自己的模型。 |

## 日常学习

- 初次进入先下载外壳、目录、当前课和眼前的地图。其他课件、语音和词典数据随使用保存。出行前点「缓存当前地区音频」，或到「工具 → 离线课件」下载选定地区、全部文字课件或整套材料。只下载一个地区时，其他地区和未访问过的扩展资料仍需联网。完整本地版保留所有文件，启动服务后可直接使用。
- 点选或划选日文查词，按 / 打开词典。词条右侧可收藏并加入间隔复习。注音开关随存档保存。声调图的上横线表示高拍，短竖线标出下降位置。单独读一个词和放进句子里的音调可能不同。
- 在跟读页允许麦克风后可以录音、看相对音高曲线并回放。两条曲线用各自的常用音域作参照，观察起伏、停顿和高低转折。波形来自设备和合成范读，不能代替发音教师。录音随本页关闭而释放，不写入存档。
- 写作页可以默写、造句、翻译和练短文。离线提示只检查词形、接续、局部线索和任务结构。请对照参考表达自行核对意思，再记录练习。开放题练习次数和有标准答案的正确率分开统计。
- 每七课可参加周测。五级模拟考均可答题、交卷和查看解析。N1 全卷 101 题，限时笔试 110 分钟，听解 55 分钟。关闭页面或刷新仍会计时，分场之间可以休息。自由练习可暂停和重听。

## 备份与模型

在「工具 → 备份与恢复」导出完整 JSON。清除站点数据、换设备或换浏览器之前请先备份。带密钥的备份必须设置至少 8 位口令，导入时先填写同一口令。恢复前会先检查文件，再由你决定是否替换当前进度。

「设置与 AI」里的伴学连接是可选的。点击服务名可填入地址和示例模型，把模型名改成账户有权使用的名称。先「测试连接」，再「保存设置」。服务商可能按用量收费。预设会随服务商调整而变化，请以服务商公布的可用模型为准。

- 网页版可选 OpenAI、DeepSeek、Gemini 和 OpenRouter 的浏览器直连预设。若地址、模型和密钥正确但浏览器仍无法连接，服务商可能限制网页访问，可改用本机版。
- 本机版从回环地址转发兼容请求，另有 Ollama 和 Anthropic 预设。Ollama 需要另外安装并启动，模型名应与本机实际安装的名称相同。中转服务填受信任的 HTTPS 地址，不能附带账号、查询参数或跳转链接。
- 本机转发程序不把请求和密钥写入日志或文件。点击保存后，密钥加密保存在当前浏览器中。只在个人设备使用自己的密钥。不要把密钥写进对话、练习或仓库。测试连接只发简短测试内容。正式请求会发给选定的服务，可能附带本课资料、练习统计、最多 5 道错题和最近 8 条本次会话。复盘还会附上本课最近的作答。换服务地址后不自动转发旧会话。
- 未配置、断网或服务报错时可继续使用本机规则与已备好的课件。扩展词典的部分词条没有可靠调型或例句，缺少录音的扩展词需要设备提供日语语音。

## 从源码运行

安装 Git 和 Node.js 22.13 或更新版本。依赖由 [package-lock.json](package-lock.json) 固定。运行和测试使用仓库里的课件、音频及渲染图，无需另装 Python、Blender 或配置模型密钥。

```powershell
git clone https://github.com/Sameliya/hiyori-nihongo.git
cd hiyori-nihongo
npm ci
npm run build
npm start
```

打开 [本机版](http://127.0.0.1:5188/)。停止服务用 Ctrl+C。若 PowerShell 限制运行 `npm.ps1`，可以使用 `npm.cmd` 和 `npx.cmd`。

开发模式使用 `npm run dev`，地址为 [127.0.0.1:5187](http://127.0.0.1:5187/)。它仅用于界面开发。测试离线缓存与本地转发应启动生产服务。

### 在哪里修改

| 要做的事 | 文件 |
| --- | --- |
| 调整页面和练习 | [React 入口](src/main.tsx)、[页面](src/pages)、[通用组件](src/ui)、[学习逻辑](src/lib) |
| 修改课文、作文要求或试卷 | [课程原稿](content/courses)、[评分要求](content/criteria)、[试题原稿](content/tests)、[编译与配音](docs/authoring.md) |
| 修改地图和角色 | [11 份 Blender 工程](models/scenes)、[建模脚本](models/build.py)、[应用内图片](public/art) |
| 排查构建和离线更新 | [Vite](vite.config.ts)、[分片](scripts/parts.mjs)、[缓存策略](scripts/worker.js)、[Source Map 清单](sourcemaps/manifest.json) |
| 修改本机服务 | [静态服务](scripts/serve.mjs)、[AI 转发](scripts/relay.mjs)、[协议测试](tests/relay.test.mjs) |
| 补充自动化回归 | [单元测试](tests)、[浏览器用例](tests/core)、[Playwright 配置](playwright.config.ts) |

若要从文字原稿重建课件，见[教学内容的编写和复核](docs/authoring.md)。配好 Python 环境后，`python -B scripts/check-authoring.py` 会在临时目录复核教学内容及五组示例音频。要从头重建全部音频，可加 `--full-audio`。

### 验证改动

```powershell
npx playwright install chromium
npm run check
```

如果改动影响了生产脚本或样式，先运行 `npm run build`，检查实际变化后用 `npm run maps:sync` 更新仓库里的映射，再运行完整检查。只想查看映射差异时运行 `npm run audit:maps`。详见[调试、回归和分支发布](docs/reproduction.md)。

| 命令 | 检查内容 |
| --- | --- |
| `npm run typecheck` · `npm test` | 类型、教学规则、试卷评分、存档、手写与音高算法 |
| `npm run audit-content` | 课文、语法、任务、例词、录音、词典排序和声调依据 |
| `npm run audit:delivery` | 发布清单、分片指纹、录音切片原始字节和地区覆盖 |
| `npm run e2e` | 独立上下文的核心浏览器回归，包括 5 套卷和 14 次周测 |
| `npm run test:timing` | FFmpeg 读取真实媒体元数据，Playwright 虚拟时钟验证分场、刷新和计分。脚本总上限小于 30 秒 |
| `npm run test:network` | 首屏实际网络字节、语音分片、改一行 CSS 的真实重新构建与离线回归 |
| `npm run test:clean` | 在临时目录从锁文件全新安装，核对构建字节并实际启动 |
| `npm run check` | 执行内容审计、单测、构建、映射核对、核心浏览器流程、限时与网络检查 |

需要复拍时先运行 `npm start`，另开 PowerShell 设置 `$env:HIYORI_PORT='5188'`，再运行 `npm run test:screens`。已装 FFmpeg 可用 `HIYORI_FFMPEG` 指定路径，否则测试使用开发依赖中的可执行文件。

正式静态文件从 `dist/index.html` 的目录引用与 `sw.js` 的外壳表读取。`scripts/release-files.mjs` 返回当前版本清单。本机增量重建会多保留一代内容寻址文件供未关的旧标签读取，这些文件不会进入新的运行包。用 `npm run make:package` 可生成面向已有 Node 的跨平台压缩包。Windows 独立包的运行时准备脚本和散列核对见 `scripts/prepare-windows.ps1`、`scripts/package.mjs --windows`。

[工程与离线架构](docs/architecture.md)　·　[词典与假名核验](docs/lexicon.md)　·　[作答规则](docs/criteria-format.md)　·　[同形词审校](docs/contrast.md)　·　[素材与许可](public/credits.txt)
