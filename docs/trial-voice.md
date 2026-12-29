# N1 独立短卷的听力合成

> 本页保留六套短卷的旧版生成对照。当前正式短卷使用 Vertex AI 分角色配音，单卷可独立下载。见[当前配音范围与静音复核](voice.md)。

[合成脚本](../scripts/voice-trial.py)直接读取 [短卷原稿](../content/trial) 的 `packet.listening`。素材由本项目编写，使用 pyopenjtalk-plus 自带的 Open JTalk 词典和 HTS Voice Mei 在本机合成，相关许可见 [credits.txt](../public/credits.txt)。无需联网调用语音服务。

## 音轨编排

每题独立编码为一段 24 kHz 单声道 MP3。六卷按 `archive`、`design`、`press`、`harvest`、`museum`、`residency` 排列。每卷按原稿次序收录「課題」「要点」「概要」「応答」「応答」「統合」。

| 题型 | 朗读次序 |
| --- | --- |
| 課題、要点、概要、統合 | 问题 → 原稿中的发言 → 再读问题 |
| 応答 | 原稿中的一句话 → 「どう答えますか。」 → 逐个读编号和答话 |

「応答」按原稿顺序朗读四条选项。页面展示和评分要使用同样的顺序，不能另行打乱。编号读作「いち、に、さん、よん」，每个编号与答话相隔 320 毫秒，下一项之前留 870 毫秒。角色换人时停顿 460 毫秒，普通题的问题和材料之间留 850 毫秒。

三种声音来自同一声库。A 的音高为 −1.2 半音，语速为 1.025 倍。B 的音高为 −4.6 半音，语速为 0.98 倍。旁白的音高为 −2.7 半音，语速为 0.96 倍，报号时降到 0.84 倍。台词中不读角色标签。每句按 [voice.py](../scripts/voice.py) 的采样率、归一化和降采样方式处理，在内存中拼接各段波形与停顿，整题只编码一次。

## 重建与复核

在仓库根目录使用 [来信录音说明](travel-voice.md) 中的独立 Python 环境和已装项目依赖的 Node.js。以下命令中的 `$py` 是该环境的 Python 路径。

```sh
"$py" -B scripts/voice-trial.py --readings
preview=$(mktemp -d)
"$py" -B scripts/voice-trial.py --packet harvest --out "$preview"
"$py" -B scripts/voice-trial.py --packet harvest --out "$preview" --verify
```

`--readings` 只打印题号、发声角色、原文与合成前端预计发音。逐句核对人名、方位、数量词和易混读法。遇到误读，在脚本的 `READ_AS` 中按单题键填写局部替换，只改变合成发音。确认后再生成整包。

```sh
"$py" -B scripts/voice-trial.py
"$py" -B scripts/voice-trial.py --verify
```

脚本把各题 MP3 连续写入 [data.pack](../public/trial-voice/data.pack)。同目录的 [index.json](../public/trial-voice/index.json) 以 `trial:<packet.id>:<i>` 为键，值为 `[起始字节, 字节数]`。每卷的 `i` 从 0 到 5。单卷试录必须指定单独的输出目录。

[texts.json](../public/trial-voice/texts.json) 保留合成时的原文。每个键对应 `ask` 和 `script`，「応答」另存 `options`。校验清单保留原始角色与标点，不包含合成时使用的假名替换、答案编号和解析。

`--verify` 将原稿与校验清单逐题比对，检查所有偏移和长度，并逐题解码检查采样率、声道、时长和音量。修改原文、语速或发音后需要重新合成。检查同一环境下的可复现性时，可以将完整输出写入另一个临时目录。

```sh
repeat=$(mktemp -d)
"$py" -B scripts/voice-trial.py --out "$repeat"
cmp public/trial-voice/data.pack "$repeat/data.pack"
cmp public/trial-voice/index.json "$repeat/index.json"
cmp public/trial-voice/texts.json "$repeat/texts.json"
```

## 应答选项与发布校验

12 道「応答」均按录音的顺序展示选项，四个位置各有三道题的正确答案。调整位置时应同步交换选项和答案索引，保持原有正确答话与解析的对应关系。本次调整改变了 10 段音频，其余 26 段逐字节保持一致。

| 卷 | 题数 | MP3 字节数 | 朗读时长 |
| --- | ---: | ---: | ---: |
| archive | 6 | 1,128,528 | 247.01 秒 |
| design | 6 | 1,134,288 | 246.38 秒 |
| press | 6 | 1,168,920 | 254.89 秒 |
| harvest | 6 | 1,081,152 | 232.10 秒 |
| museum | 6 | 1,063,104 | 230.44 秒 |
| residency | 6 | 1,113,384 | 249.51 秒 |
| 合计 | 36 | 6,689,376 | 1,460.34 秒 |

已对照卷面核查 275 个发声单元，包括 12 道「応答」的 48 个选项。检查了「一脚（いっきゃく）」「何度も通った（かよった）」「五分（ごふん）」等读法。设计卷的「二脚（にきゃく）」只出现在「統合」的书面选项里，不会在该题音频中读出。发音检查依据 Open JTalk 的合成前端输出，长句语气与自然度尚未由日语母语者逐题听审。

在 macOS arm64、Python 3.12.6、libsndfile 1.2.2 下连续重建两次，三个文件均逐字节一致。36 段分别由 SoundFile 和 FFmpeg 9.0.2 独立解码通过。音频包 SHA-256 为 `5294e49a854dd8386fed9d9634ef4327243782caeccc1d1e07c20c6f94928ab8`。换平台或编解码器版本后，MP3 字节可能变化。
