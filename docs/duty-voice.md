# 「替林值班」的电话录音

> 本页保留17 章值班来电的旧版底稿和核对方法。当前发布包使用 AivisSpeech，制作和校验见[全站配音](voice.md)。

[17 章值班原稿](../content/duty)每章有一通电话和一条隔天留言。只读日语台词，不读提示、问题、注解或选项。交接簿里的书面材料没有混入录音。

[voice-duty.py](../scripts/voice-duty.py) 在本机调用 Open JTalk 与 HTS Voice Mei，复用[短卷的语音处理](../scripts/voice-trial.py)。相关许可见[素材署名](../public/credits.txt)。独白用同一个音色，对话按发言轮流使用两个预设，分别降 1.2 和 4.6 个半音。同一人物隔天再来电时尽量沿用原预设。句间留 350 毫秒，换人留 460 毫秒。整段以 PCM 拼完，再编码一次，每段都是可单独解码的 24 kHz 单声道 MP3。

| 章节 | 语速倍数 | 音频数 | 秒 | MP3 字节数 |
| --- | ---: | ---: | ---: | ---: |
| 博多至那霸 | 0.81 | 6 | 92.49 | 414,312 |
| 神户至大阪 | 0.87 | 6 | 106.04 | 478,320 |
| 仓敷至五箇山 | 0.93 | 10 | 231.08 | 1,073,256 |
| 横滨至群马 | 0.98 | 8 | 215.25 | 1,021,536 |
| 下北泽、商店街 | 1.02 | 4 | 164.23 | 799,968 |
| 合计 | | 34 | 809.08 | 3,787,392 |

## 原文与读音

使用[本机配音环境](travel-voice.md#复现)，下列命令中的 `$py` 指向虚拟环境内的 Python。先看原文和预计读音，特别核对人名、时间和数量词。比如「横を向いてる」的「向いてる」读作「むいてる」，「外で録る」读作「そとでとる」，「舞台の袖まで十分聞こえる」的「十分」读作「じゅうぶん」。需要调整时，只在脚本的 `READ_AS` 中修改指定录音的合成输入，并在 `PROBES` 中保留要核对的读音。

```sh
"$py" -B scripts/voice-duty.py --readings
work=$(mktemp -d)
"$py" -B scripts/voice-duty.py --chapter theatre --out "$work/preview"
"$py" -B scripts/voice-duty.py --chapter theatre --out "$work/preview" --verify
```

## 重建和核对

```sh
"$py" -B scripts/voice-duty.py
"$py" -B scripts/voice-duty.py --verify
```

默认整包写入 [public/duty-voice](../public/duty-voice)。按章依次存放 `duty:<id>:call` 与 `duty:<id>:later`。每个键在 `texts.json` 中对应原稿的 `script` 数组，在 `index.json` 中对应 `data.pack` 内的起始字节和字节数。校验会比对原文、读音、索引顺序和连续性，逐段解码，检查采样率、声道、时长、音量、首尾静音及重复录音。

反复改稿时，在同一台机器、同一环境下可加 `--cache "$work/cache"`。台词、合成读法、音高、语速或停顿变化时会重新合成相应片段。比较可复现性时请省略缓存参数。

```sh
"$py" -B scripts/voice-duty.py --out "$work/repeat"
for file in data.pack index.json texts.json
do
  cmp "public/duty-voice/$file" "$work/repeat/$file"
done
```

本轮在 macOS arm64、Python 3.12.6、libsndfile 1.2.2 环境中核对了 77 个发声单元。34 段都通过 SoundFile 和 FFmpeg 9.0.2 独立解码。合成前端的读音检查无法评估自然语气，尚未由日语母语者逐条听审。

整包的 SHA-256 为 `2bb1d70c453a79b3652db57f1e3e2ed350c5f5f5a770c787682e78b3a5a87553`。表中时长按解码采样数单独取两位小数，合计使用未取整的时长。
