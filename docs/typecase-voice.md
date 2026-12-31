# 活字房离线范读

> 本页保留汉字练习的旧版底稿和核对方法。当前发布包使用 AivisSpeech，制作和校验见[全站配音](voice.md)。

[12 张字表](../content/typecase/)各有 82 行。每行提供词音和完整例句，共 1968 段，约 78 分 27 秒。词音以 `词头・平假名` 为键，例句以日文原文为键，保留字形与标点。

[增量索引](../public/typecase-voice/index.json)只收录 980 个词音和 984 条例句。值为 `[起点字节, 长度字节]`，从 [data.pack](../public/typecase-voice/data.pack) 截取即可得到独立的 24 kHz 单声道 MP3。「巡回」复用 `kanji`，「老婆」「就職」「麺」复用 `contrast`。重建时脚本会核对 `src/data/voice-*.json` 和其他 `public/*-voice/index.json`，跳过已有键。

## 校对与重建

在项目根目录使用 [Python 语音环境](../scripts/requirements.txt)。本次使用 Python 3.12、pyopenjtalk-plus 0.4.1.post11、jaconv 0.5.0、NumPy 2.5.5 和 SoundFile 0.14.0。[脚本](../scripts/voice-typecase.py)在本机运行，最多两个合成进程。使用项目原有的 Open JTalk 和 HTS Voice Mei，许可见 [credits.txt](../public/credits.txt)。

```sh
python -B scripts/voice-typecase.py --readings
python -B scripts/voice-typecase.py --verify
```

- `--readings` 输出表号与行号、词音键、词头合成输入与发音、例句原文、例句合成输入与发音。可加 `--batch 11` 单查第 11 张表。
- `--verify` 检查词头与句中对应位置的读音、键名和顺序、连续字节范围，并逐段解码新包及复用片段，检查采样率、声道、时长、波形和异读同音频。自动检查不能判断所有语境或口音是否自然。

按需要选择全量重建、增量更新或指定目标字重录。默认输出到 `public/typecase-voice`，试制时可用 `--out` 指定其他目录。

```sh
python -B scripts/voice-typecase.py
python -B scripts/voice-typecase.py --incremental
python -B scripts/voice-typecase.py --incremental --redo 脈 --redo 描
```

增量构建按键复用输出目录里的片段。只改中文释义无需配音。只改合成规则时，用 `--redo` 指定目标字，重录该行在增量包内的录音。换声库或统一调整语速时请全量重建。此次另在临时目录重录 17 段，音频包和索引均与定稿逐字节一致。

## 读音处理

词头和句内目标词分别核对。例如「摩耗」保留正字读音「まもう」，合成发音为「マモー」。「読書三昧」两处均为「ドクショザンマイ」。仅在合成输入里纠正多音字，例如「写真の縁」读作「しゃしんのふち」。原稿和索引键不随之改变。

本地声库直接合成「脈」和「膜」、「描写」和「某社」时，曾分别生成完全相同的波形。脚本在合成「ミャ」「ビョ」时把辅音与滑音分开标注，保持原有拍数和元音。其他片段沿用 [voice.py](../scripts/voice.py) 的合成流程。「旋律」「戦慄」等同读词允许产生相同的音频。
