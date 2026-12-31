# 随包授权材料与发布检查

当前构建将来源说明和笔顺数据放在离线包中。设置里的「教学数据与素材来源」能打开 `credits.txt`，并提供单独的假名笔顺 JSON 和署名说明。

| 素材 | 发布包与核对点 |
| --- | --- |
| KanjiVG 假名 SVG 路径 | `licenses/kanjivg/strokes.json` 按字形索引，和 [源码数据](../src/data/strokes.json)逐字节一致。[说明文件](../public/licenses/kanjivg/NOTICE.txt)列作者、来源、修改及 CC BY-SA 3.0 Unported 链接。运行代码仍用只包含该数据的独立 `strokes-*.js` 模块 |
| 词典及分词资料 | 词典数据以单独的分片发布。保留 [credits.txt](../public/credits.txt) 中 CC BY-SA 4.0、相关词典及例句来源。更新词典或替换例句时应再次核实来源与授权 |
| 字体 | `fonts/OFL.txt` 和 `fonts/Journal-OFL.txt` 跟随静态包和原生资源。检查子集的命名及对应版权信息 |
| 日语范读 | 当前发布包使用 AivisSpeech 三种音色。版本见 [素材说明](../public/credits.txt)，公开发行前分别核查音色和模型的使用条件。旧版范读保留在仓库中，原署名随素材保留 |
| 原生依赖 | Capacitor 工程在 `www/credits.txt` 追加随锁文件核对的运行时许可。静态版不含这些原生组件 |
| 美术与教学内容 | 场景、图标和道具保留 Blender 来源，原创稿件与练习按文件保留。上架前单独存放模型、声音供应商授权与项目素材的取得记录 |

[KanjiVG](https://kanjivg.tagaini.net/) 和 [CC BY-SA 3.0 条款](https://creativecommons.org/licenses/by-sa/3.0/legalcode.en)是笔顺数据的核对依据。这里把提取、排序的路径数据与相应笔顺演示按同一许可列出。将数据拆成独立文件方便下载、归属核对及再利用。产品是否构成改编或汇编，以及商店分发条件、技术限制能否满足各项许可，仍需以最终交付版本做合规审核。

`npm run audit:delivery` 核实笔顺数据和说明可从当前版本到达，核对原始 JSON 与交付字节。移动端打包分别验证文件列表与内容。测试没有替代商店审核或法律意见。
