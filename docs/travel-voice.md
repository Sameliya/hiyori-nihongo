# 沿途来信与 N1 加练的离线语音和注音

> 本页保留来信和加练的旧版底稿和核对方法。当前发布包使用 AivisSpeech，制作和校验见[全站配音](voice.md)。

[补录脚本](../scripts/voice-supplement.py)从 [N1 词表](../src/advanced/vocabulary.ts)、[章节](../src/story/chapters.ts)和[语境例句](../content/glossary-examples.json)读取当前导出的字符串。它复用 [voice.py](../scripts/voice.py) 的本地 Open JTalk 合成与 MP3 编码流程，使用 pyopenjtalk-plus 自带的词典和 HTS Voice Mei。素材署名与许可见 [credits.txt](../public/credits.txt)。运行时只需生成好的资源，无需 Python、外部语音服务或设备日语语音。

## 资源格式

每段是可单独解码的 24 kHz 单声道 MP3。[data.pack](../public/travel-voice/data.pack) 依次拼接各段，[index.json](../public/travel-voice/index.json) 将每个键映射到 `[起始字节, 字节数]`。单词键为 `term・reading`，来信和例句分别以完整的 `chapter.letter` 和 `word.example` 为键，保留原标点。

[ruby.json](../public/travel-voice/ruby.json) 使用同一组来信和例句键。完整对象可以传给 [useRuby](../src/lib/japanese.ts)，每个值是一个分词数组。每项含原文，可选字段依次为假名读音和词典原形，例如 `["踏まえ","ふまえ","踏まえる"]`。改动例句或来信后，应一起重建并提交这三个文件。

| 内容 | 段数 | MP3 字节数 | 时长 |
| --- | ---: | ---: | ---: |
| 新录 N1 单词 | 21 | 90,144 | 19.87 秒 |
| 日文原信 | 17 | 1,926,192 | 397.29 秒 |
| 加练例句 | 25 | 506,016 | 100.67 秒 |
| 多音词和语境补录 | 3 | 59,448 | 10.66 秒 |
| 合计 | 66 | 2,581,800 | 528.50 秒 |

音频索引另占 11,340 字节，注音占 36,957 字节。其余 4 个词「大幅、踏まえる、戻す、補う」使用原音频库。脚本读取 `src/data/voice-*.json` 自动去重，不写入原有音频目录。

## 复现

在项目根目录中使用已安装项目依赖的 Node.js 22.13+ 和 Python 3.12。尚未准备 Node 依赖时，先按照[原稿编辑说明](authoring.md)设置工作区。以下示例使用临时环境，版本取自 [requirements.txt](../scripts/requirements.txt)。

```sh
work=$(mktemp -d)
python3 -m venv "$work/venv"
py="$work/venv/bin/python"
"$py" -m pip install --no-cache-dir numpy==2.5.5 pyopenjtalk-plus==0.4.1.post11 soundfile==0.14.0 SudachiPy==0.7.0 sudachidict-core==20261015 jaconv==0.5.0
"$py" -B scripts/voice-supplement.py --readings --verify
"$py" -B scripts/voice-supplement.py --out "$work/check"
cmp public/travel-voice/data.pack "$work/check/data.pack"
cmp public/travel-voice/index.json "$work/check/index.json"
cmp public/travel-voice/ruby.json "$work/check/ruby.json"
```

`--verify` 仅读取现有文件，验证键、注音、合成前端读音、字节区间、解码、声道、采样率、时长与信号。去掉 `--verify` 和 `--out` 就会重建 `public/travel-voice/` 的三份文件，合成缓存留在临时目录并在退出时清理。

### 追加练习

按原音频脚本的输入习惯准备 UTF-8 JSON。键是网页查找用的文字，值是实际朗读稿或包含朗读稿的对象。可用假名指定地名、人名、日期等读法。可选字段 `expect` 写入按空格分隔的片假名片段，发音检查会在缺少任一片段时中止。

```json
{
  "明日、駅でお会いしましょう。": "あした、駅でお会いしましょう。",
  "山田さんは七時に来ます。": {
    "text": "やまださんは七時に来ます。",
    "speed": 0.9,
    "pitch": -2,
    "expect": "ヤマダサン シチジ"
  }
}
```

```sh
"$py" -B scripts/voice-supplement.py --readings --extra extra.json --out "$work/preview"
"$py" -B scripts/voice-supplement.py --verify --extra extra.json --out "$work/preview"
```

每次完整重建都会从原稿读取全部内容。可重复传入 `--extra` 追加音频，后续重建和验证时需要带上同一组补充文件。注音覆盖章节、词表和正式选定的三条补录例句。长篇稿件按日文句号、问号、感叹号和换行分句，整段仍保留一个查询键。

## 读音与校验边界

词音检查比对假名、拍数和重音短语边界。信件每章单独检查部分易错发音，包括「山田先生、田中先生、七時、五百円、二日間、何人」。对「この札」的「ふだ」、「宿の分」的「ぶん」、对人的敬称「方」的「かた」等作了上下文订正。只改变合成输入，原信文字保持不变。初级来信放慢语速，后续沿用对应课程的分级语速。

注音复用[词典例句标注器](../scripts/example-voices.py)和 Sudachi 词典，按语境修订「山道（やまみち）」「修業（しゅうぎょう）」「購入日（こうにゅうび）」等词。45 段原文共 1,820 个分词，逐段比对注音与 Open JTalk 预期发音，处理长音、助词读法和浊音异写。通过页面实际使用的 `readingGroups` 和 `rubyUnits` 核对所有 910 处汉字及反复记号都有注音，25 个目标词均能通过原表记或词典原形识别。

此版在 macOS arm64、Python 3.12.6、libsndfile 1.2.2 下生成。66 段均通过 SoundFile 独立解码，追加三条例句后原 63 段的偏移与字节保持一致。音频包 SHA-256 为 `271675b629a0db8deab63cf20cd36718f2872418c0007c8a4aee770bfa9fa416`。操作系统、语音词典和编解码器的版本变化可能改变字节结果。当前核对覆盖合成前端的读音及文件可播放性，尚未由日语母语者逐句听审长句停顿、语流重音和引语语气。
