# 活字房

「车站小邮局」和「沿途小报」都能进入活字房。直接打开 `#typecase/1` 看第一站，`#typecase/1/1` 进入第一盘。第一盘由「日、人、月、名」组成。

## 字与用例

日本文化厅的[常用汉字表](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/kanji/)以一般社会生活中的书面日语为范围。[文化厅说明](https://www.bunka.go.jp/prmagazine/rensai/kotoba/kotoba_009.html)列出 2,136 个字种和 4,388 个音训。活字房每个字选一个词、一个例句，不涵盖每个字的全部音训。[JLPT 指南关于词表的说明](https://www.jlpt.jp/reference/pdf/guidebook1.pdf#page=64)也解释了考试为什么没有发布一份固定的必背清单。

- [字种索引](../content/typecase/joyo.txt)只取[音训检索页](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/kanji/joyokanjisakuin/)本表各行的首字，按 Unicode 码点排序。没有引入该页的例句、读音、释义和旧字栏。
- [已有词条](../content/typecase/seen.tsv)的三列分别是目标字、词头和读音。4,290 个邮局词头里共出现 1,307 个表内字。选择时还要满足语境可用、能完整补字和不重复等条件，最终有 1,152 个字直接沿用其中的词头及录音。
- 余下 984 个用例分成十二份 `case01.tsv` 至 `case12.tsv`，每份 82 个。用半角竖线分成目标字、日语词头、平假名读音、中文释义和例句五列。这些原创用例另含 99 个原有词头出现过、却缺少合适挖空句的字。
- [字柜顺序](../content/typecase/drawers.txt)按站保存。100 站共 534 盘，每盘 4 枚。编排优先考虑课程起点、用字频率和词义。同盘避免「歌／唄」「摩／磨」「料／糧」等在特定语境可互换的字。顺序属于存档格式，改动需要兼顾已经开盘的进度。

[构建脚本](../scripts/typecase.ts)对照课程、词袋和新增用例。每个词头及整句只出现一次目标字。对「𠮟」等表外基本平面字按码点处理，查找时允许输入「叱、剥、頬、填」。第二轮以完整词的读音判定，[可接受读法](../content/typecase/readings.tsv)用词头关联。判定的范围是该例句中复核过的读法。

## 重建字表和字体

下载文化厅音训检索页 HTML 到本地。核对当前字集可运行下列命令，只有显式加 `--write` 才会替换项目字表。

```sh
node scripts/extract-typecase.mjs /path/to/index.html
```

页面用 [Noto Serif JP](https://fontsource.org/fonts/noto-serif-jp) 的 500 字重制作独立子集。从 Fontsource 6.0.0 日语切片提取字形并保留单字水平度量，命名为 Hiyori Type。这个子集只用于独立的字块，按需下载。完整许可见 [OFL.txt](../public/fonts/OFL.txt)。

```sh
source_dir=$(mktemp -d)
npm install --prefix "$source_dir" --ignore-scripts @fontsource/noto-serif-jp@6.0.0
python3 scripts/subset-typecase.py "$source_dir/node_modules/@fontsource/noto-serif-jp"
python3 scripts/subset-typecase.py
```

[活字房语音说明](typecase-voice.md)记录了独立词音、整句范读和字节索引的生成方法。 [状态测试](../tests/typecase.test.ts)验证一份存档排完所有字盘的两轮作答、辅助与回拨时钟。[手机回归](../tests/core/typecase.spec.ts)检验触摸、离线重开、错答恢复和异体字搜索。
