# 沿途小报的离线范读

> 本页保留小报的旧版底稿和核对方法。当前发布包使用 AivisSpeech，制作和校验见[全站配音](voice.md)。

[合成脚本](../scripts/voice-press.py)读取[第 61～100 站的 40 期小报](../content/press/index.ts)。每期有三条语法练习，每条分别朗读填好正确答案的校样和另一则短讯。全套 240 段，约 37 分 22 秒。

[索引](../public/press-voice/index.json)直接用完整日文作键，保留原有标点、引号与空格。校样取 `proof[0].replace('＿＿', proof[1])`，短讯取 `news[0]`。值为 `[字节起点, 字节长度]`，从 [data.pack](../public/press-voice/data.pack) 截出对应范围即可得到一段独立的 24 kHz 单声道 MP3。

## 本地生成与核对

在项目根目录运行，先准备项目的 Node 依赖和 [Python 语音环境](../scripts/requirements.txt)。本次使用 Python 3.12、pyopenjtalk-plus 0.4.1.post11、NumPy 2.5.5 和 SoundFile 0.14.0。脚本复用 [voice.py](../scripts/voice.py) 的 Open JTalk 与 HTS Voice Mei，最多同时开启两个合成进程，素材许可见 [credits.txt](../public/credits.txt)。

```sh
python -B scripts/voice-press.py --readings
python -B scripts/voice-press.py --verify
```

- `--readings` 只打印编号、原句与合成器给出的读音。编号按 120 条练习顺序排列，`a` 是校样，`b` 是短讯。脚本只在合成输入中处理多音字和人名，例如林读「リン」，小晴按项目角色名 Haru 读「ハル」，「一行」在译文中读「いちぎょう」。
- `--verify` 核对原文键、顺序、读音检查点和字节范围，并逐条解码，检查格式、声道、采样率、时长、波形和重复片段。自动检查无法替代逐句人工听审。

下列命令分别适合全量重建、仅更新换过原文的句子、原文未变但改了读音规则的情况。按需要选用一条。默认输出到 `public/press-voice`，可用 `--out` 指定另一目录试制。

```sh
python -B scripts/voice-press.py
python -B scripts/voice-press.py --incremental
python -B scripts/voice-press.py --incremental --redo 98a --redo 99a
```

增量模式按原文复用已有片段。只改读音时必须指定相应的 `--redo`，更换音色或语速时请全量重建。变更后再运行 `--verify`。本次在临时目录重录 98a 和 99a、复用其余 238 段，所得索引和音频包均与全量结果逐字节一致。
