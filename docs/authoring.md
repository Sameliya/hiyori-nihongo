# 编辑课程和语音

应用使用已提交的课件、语音包和索引。修改界面只需 [Node.js 构建流程](../README.md#从源码运行)。以下命令用于维护教学内容，在仓库根目录执行。编写脚本会改动正式文件，建议在独立的 Git 分支处理，并在提交前比较差异。

## 调整一站的学习内容

工作流与站名见[用词约定](terminology.md)。保留课件原名和原文，避免破坏已有播放键、摘抄和搜索。面向学习者的主题另写在 [content/station](../content/station/) 中。不要在课程、手帐和地图分别命名。

1. `topic` 用一句话写清要学会做什么。选六个本课实际词头放在 `words`，优先考虑委托和例句要用的词。其余词由课件自动补入折叠区。
2. `check` 依次写新情境阅读、句式判断和听辨。第一题给够推理依据，第二题必须直接考本站句式，第三题使用现有听力对话并另写问法，不在听前选项中泄露答案。每题三个选项，`key` 从 0 开始，`why` 说明判断依据和常见误解。
3. `tomorrow` 和 `week` 用两个不同的场合检验同一句式。避免只换人名，避免和模拟卷共用原文或干扰项。不要在解析里提前给出后面的题目。
4. 改题后请按[盲审流程](station-review.md)找另一位审题人作答。兼容检查会核对存档内的首答与答案，已经发出的题若改变选项语义、顺序或下标，要先安排版本与旧答卷迁移。
5. 运行 `npm test`、`npm run build`、`npm run audit:delivery`。照[手机检查步骤](reproduction.md)验证新档、断网和恢复。

## 先确定要改的文件

| 内容 | 可编辑输入 | 规则 |
| --- | --- | --- |
| 100 课的词汇、语法、课文、听写与表达 | [课程原稿](../content/courses) | [字段约定](content-format.md) |
| 作答目标和辨析 | [判定条件](../content/criteria) | [口语和写作规则](criteria-format.md) |
| 旅途与章末回信 | [委托脚本](../content/journey)、[章节与来信](../src/story/chapters.ts)、[手帐标题断行](../src/story/headlines.ts) | [故事与出处](letters.md)、[场景和道具](../models/README.md) |
| 精读里的「夹一句原文」 | [100 份原文片段和问题](../content/close-reading) | 从本课原文精确截取四处互不重叠的片段，修改原文时一起核对[定位](../src/lib/closeReading.ts) |
| 周测、纪念章和章背 | [每周七个新情境](../content/weekly)、[珐琅章](../models/weekpins.py) | [题目与章背规则](exam-format.md)、[旧题快照](../content/weekly-legacy.json) |
| 替林值班 | [17 封值班委托](../content/duty) | 首次留言、书面依据和隔日回电分别审读。见[录音与键名](duty-voice.md) |
| 五级考试与两套增补卷 | [试题原稿](../content/tests)、[B、C 卷](../content/reserve) | [试题格式](exam-format.md) |
| 短卷和考后练习 | [独立短卷](../content/trial)、[考后任务](../content/repair) | [口径和入口](learning.md) |
| 词袋、活字和校稿 | [配袋规则](../scripts/mailbags.ts)、[补充字例](../content/typecase)、[小报](../content/press) | [入柜规则](typecase.md)、[校稿与回信](press-voice.md) |
| 句子拆解、段落边界 | [分层标记](../content/syntax.txt)、[分段](../content/paragraphs.json) | [语法和拆解](architecture.md) |
| 读音、分词、例句和调型 | [词典源](../content/lexicon)、[读音表](../content/readings.json)、[补充词表](../content/glossary) | [来源、范围和重建](lexicon.md) |
| 日中专项 | [汉字音读](../content/sound-laws.txt)、[同形异义](../content/contrast.json) | [同形词审校](contrast.md) |

## 准备环境

准备 Python 3.13 环境。下文的 `python` 指向已激活的环境。在 Windows PowerShell 中也可直接用 `& .\.venv-author\Scripts\python.exe` 代替。

```powershell
npm ci
python -m venv .venv-author
.\.venv-author\Scripts\Activate.ps1
python -m pip install -r scripts/requirements.txt
```

## 先复现已发布的课件

这一步适合检查新环境。使用完整的 Git 克隆，Python 环境需要能找到上面的依赖。校验命令从原稿重新生成目标文件，比较完会移除本次临时目录。它不会改动课程目录里的文件。

```powershell
python -B scripts/check-authoring.py
```

[复核脚本](../scripts/check-authoring.py)核对课程、考题、正文和初级注音、补充词表、词典例句注音及配音输入，还会合成 `pitch`、`onyomi`、`kana`、`day1` 和 `cue` 五组音频。其余组复用已提交的索引来确定哪些词还需要单录。对比时只统一 JSON 文件换行符，音频按字节核对。

在 macOS 等环境，MP3 编码的帧长可能与原 Windows 样本不同。可另跑 `python -B scripts/check-authoring.py --portable`。这个模式保留原本的文本校验，对这五组音频按语句键和各自索引独立切片，检查 MP3 帧与解码后的采样数，再比较整段波形、相对增益与局部误差。[判定阈值在比较脚本中](../scripts/compare-clips.py)。偏移量不跨平台复用。通过此项只说明这一组样本在规定容差内，并不意味着逐字节相同或通过了母语者审听。

需要完整重建旧课件语音时执行 `python -B scripts/check-authoring.py --full-audio`。它从空的音频目录和空的语音索引开始，生成所有分组、词典例句和 N1 定时音轨。此步骤使用本机 CPU 合成语音，耗时与处理器有关。程序不会原速播放考试音频。当前复核环境为 Windows x64、Python 3.13 和锁定版本的依赖。更换平台或编解码器后，音频字节可能变化，需检查具体差异。

## 从文本到课件

下面的命令用于编辑新版课件，会更新工作目录里的输出。

```powershell
npm run content:compile
python -B scripts/annotate.py
python -B scripts/intro-ruby.py
python -B scripts/teaching-voices.py --align-existing
git diff --stat -- content public src/data
```

1. [解析器](../scripts/parse.ts)按字段解析原稿。[编译入口](../scripts/compile.ts)输出 `.scratch/source.json`，只执行这一步就能核对课数和试题数量。
2. [标注器](../scripts/annotate.py)结合课内读音、分词、词典和人工纠正生成 `public/library.json`、`public/furigana.json`、`public/glossary.json` 以及相关的 `content/voice-*.json`。先看 `.scratch/reading.tsv` 与 `.scratch/pitch.tsv`，再复核多音词、接续和人名。
3. [初级注音](../scripts/intro-ruby.py)补齐 N5 提示里的短语。[词头校正](../scripts/teaching-voices.py)调整已有语音输入，并根据现有索引计算需要单独录制的教学词头。词头有增删时，在更新相关包和索引后再运行一次，复核是否仍有缺键。

### 两套调型参考的边界

签入版本的补充词表早于主课词卡的修订。复核脚本使用 `python -B scripts/annotate.py --release-glossary`，从 [ed2d5ff 的词典](https://github.com/Sameliya/hiyori-nihongo/blob/ed2d5ff94d6c7838d4049aed1f3fbfeba7cf7722/dictionary.json)读取旧的补充词表调型依据，并校验原文件散列。主课词卡始终使用当前词典，保留「喫茶店」和「おっしゃる」的修订。历史字典不进入网页构建。浅克隆需要先执行 `git fetch --unshallow origin`，GitHub 源码 ZIP 用户可改用完整克隆。

编写新内容时不加该参数。当前词典重标后，「一週間」的补充词表调型由 2 变为 3，「何本」由空值变为 1。校正已有语音输入后，`voice-gloss.json` 仍有「一週間」一条差异。发布新课件前应按语境复核，并更新受影响的录音。常规 `npm run build` 直接使用签入版本。

## 按需生成音频

全站日语语音由 D4C 的 AivisSpeech 制作。修改课件后按[录音清单与装配流程](voice.md)核对读音和角色，按句补录，再验证逐题包和整卷时间表。本节以下命令供历史底稿复核，单独重建旧录音不会更新当前发布包。

[voice.py](../scripts/voice.py)读取 `content/voice-组名.json`，输出 `public/voice/组名.pack` 及 `src/data/voice-组名.json`。同一个键对应起始字节和片段长度。语音包和索引应一起提交。合成临时片段写在 `.scratch/clips`，更换引擎或处理算法时请使用干净工作目录。素材和发声库许可见[署名说明](../public/credits.txt)。

```powershell
# 小范围试录。pitch 中有 5 段高低音对照
python -B scripts/voice.py pitch

# 例子。按实际变动的组名选择，day1 对应第 01 至 10 课
python -B scripts/voice.py day1 gloss teaching
```

| 内容 | 生成步骤 |
| --- | --- |
| 假名 | `node --import tsx scripts/kana-voices.ts`，再运行 `python -B scripts/voice.py kana` |
| 角色与旅行场景 | `node --import tsx scripts/special-voices.ts`，再运行 `python -B scripts/voice.py talk travel` |
| 音读工坊 | `python -B scripts/on-reading.py` 一起生成录音稿、分片包和索引 |
| 同形异义 | 核对 `content/contrast-ruby.json`、`content/voice-contrast.json` 和已有复用键，再运行 `python -B scripts/voice.py contrast` |
| 词典例句 | `python -B scripts/example-voices.py --prepare --render --verify`。只检查已提交的音频时使用 `--verify` |
| N1 定时听解 | 完成课程解析和标注后运行 `node --import tsx scripts/n1-cues.ts`、`python -B scripts/voice.py cue examN1`、`python -B scripts/n1-track.py`。最后一步用时间表离线拼接音轨 |

### 手帐和新增题库的录音

上面的 `--full-audio` 处理原有的词典、课件与 A 卷。下列内容有独立录音键、索引和重建脚本。

- [来信、加练、出发试题](travel-voice.md)用日文原文或稳定题号定位音频。改原文前先查录音键和注音键。
- [活字房](typecase-voice.md)复用已录过的词和例句。[小报](press-voice.md)分别录校样完整句和隔日读者回信。
- [独立短卷](trial-voice.md)与 [B、C 整卷](reserve-audio.md)各自有听解材料。增补整卷的逐题播放与限时音轨必须来自同一份文本。
- [值班留言](duty-voice.md)使用 [voice-duty.py](../scripts/voice-duty.py)，[周测](exam-format.md)使用 [voice-week.py](../scripts/voice-week.py)。先用 `--readings` 核对读音，再按需输出文件，用 `--verify` 核对文本、时长和编码数据。修改章背或开场文字无需重录。
- 手帐使用的字形由 [subset-journal-font.py](../scripts/subset-journal-font.py) 收集。改标题后检查中文、日文和符号。调整活字印面还要复核[活字字形子集](../scripts/subset-typecase.py)。

## 核验与提交

```powershell
python -B scripts/audit-lexicon-voice.py
python -B scripts/example-voices.py --verify
python -B scripts/voice-duty.py --verify
python -B scripts/voice-week.py --verify
npm run audit-content
npm run build
npm run audit:delivery
```

最后按[复核步骤](reproduction.md)检查映射、浏览器和缓存。N1 计时检查使用 FFmpeg 元数据与浏览器虚拟时钟。抽听要重点检查例词重读、数字和助数词、同形词的上下文。自动解码通过只说明音频可以读取。
