# 编辑课程和语音

应用使用已提交的课件、语音包和索引。修改界面只需 [Node.js 构建流程](../README.md#从源码运行)。以下命令用于维护教学内容，在仓库根目录执行。编写脚本会改动正式文件，建议在独立的 Git 分支处理，并在提交前比较差异。

## 先确定要改的文件

| 内容 | 可编辑输入 | 规则 |
| --- | --- | --- |
| 100 课的词汇、语法、课文、听写与表达 | [课程原稿](../content/courses) | [字段约定](content-format.md) |
| 作答目标和辨析 | [判定条件](../content/criteria) | [口语和写作规则](criteria-format.md) |
| 五级考试 | [试题原稿](../content/tests) | [试题格式](exam-format.md) |
| 句子拆解、段落边界 | [分层标记](../content/syntax.txt)、[分段](../content/paragraphs.json) | [语法和拆解](architecture.md) |
| 读音、分词、例句和调型 | [词典源](../content/lexicon)、[读音表](../content/readings.json)、[补充词表](../content/glossary) | [来源、范围和重建](lexicon.md) |
| 日中专项 | [汉字音读](../content/sound-laws.txt)、[同形异义](../content/contrast.json) | [同形词审校](contrast.md) |

## 从文本到课件

准备 Python 3.13 环境。下文的 `python` 指向已激活的环境。在 Windows PowerShell 中也可直接用 `& .\.venv-author\Scripts\python.exe` 代替。

```powershell
npm ci
python -m venv .venv-author
.\.venv-author\Scripts\Activate.ps1
python -m pip install -r scripts/requirements.txt
npm run content:compile
python -B scripts/annotate.py
python -B scripts/intro-ruby.py
python -B scripts/teaching-voices.py --align-existing
git diff --stat -- content public src/data
```

1. [解析器](../scripts/parse.ts)按字段解析原稿。[编译入口](../scripts/compile.ts)输出 `.scratch/source.json`，只执行这一步就能核对课数和试题数量。
2. [标注器](../scripts/annotate.py)结合课内读音、分词、词典和人工纠正生成 `public/library.json`、`public/furigana.json`、`public/glossary.json` 以及相关的 `content/voice-*.json`。先看 `.scratch/reading.tsv` 与 `.scratch/pitch.tsv`，再复核多音词、接续和人名。
3. [初级注音](../scripts/intro-ruby.py)补齐 N5 提示里的短语。[词头校正](../scripts/teaching-voices.py)调整已有语音输入，并根据现有索引计算需要单独录制的教学词头。词头有增删时，在更新相关包和索引后再运行一次，复核是否仍有缺键。

**发布版本与重新标注的差别**　用当前词典重跑时，课程和正文注音与签入版本相同。补充词表里「一週間」的调型由 2 变为 3，「何本」由空值变为 1。校正已有语音输入后，`voice-gloss.json` 仍有「一週間」一条差异。发布快照保留了当时的数据和配套录音。重编后要在语境里复核这些差异，同时更新受影响的录音。常规 `npm run build` 不会自动改写教学内容。

## 按需生成音频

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

## 核验与提交

```powershell
python -B scripts/audit-lexicon-voice.py
python -B scripts/example-voices.py --verify
npm run audit-content
npm run build
npm run audit:delivery
```

最后按[复核步骤](reproduction.md)检查映射、浏览器和缓存。N1 计时检查使用 FFmpeg 元数据与浏览器虚拟时钟。抽听要重点检查例词重读、数字和助数词、同形词的上下文。自动解码通过只说明音频可以读取。
