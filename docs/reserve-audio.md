# N1 B、C 卷听解录音

> 本页记录 B、C 卷的旧版时序和语音底稿。当前正式三卷按新的发声长度重新分配预读和作答时间。见[当前配音范围与静音复核](voice.md)。

[B 卷听力原稿](../content/reserve/N1B/listening.txt)和 [C 卷听力原稿](../content/reserve/N1C/listening.txt)各含 29 组材料、30 道题。两种练习方式用同一份原稿和同一组语音。录音由本机 Open JTalk 与 HTS Voice Mei 合成，声库和词典许可见[项目署名](../public/credits.txt)。播放不依赖设备上的日语语音服务。

## 自由练习

每卷在 [public/reserve-voice](../public/reserve-voice) 下有独立目录。`texts.json` 保存题号到 `{type, material, prompt, answers}` 的映射。解析时将 `¶` 转为换行，保留原始文字和答案顺序。题号为 72～101，发言和选项从 0 开始编号。

| 录音键示例 | 内容 |
| --- | --- |
| `N1B-72:line:0` | 第 72 题第一段发言 |
| `N1B-72:prompt` | 第 72 题的问句 |
| `N1C-83:choice:0` | 第 83 题在原稿中的第一个选项 |

`data.pack` 顺次存放可单独解码的 24 kHz 单声道 MP3。`index.json` 将每个键映射到 `[起始字节, 字节数]`。即时应答不读「どう答えますか。」。只有概要理解和即时应答收录选项。第 100、101 题的每条发言都有两个键，共用同一个字节区间，问题各自录制。

## 限时听解

[编排脚本](../scripts/reserve-audio.ts)使用项目的 `parseExam`、`recordingKeys`、`spokenOptions` 和 `shuffle`。限时模式按 `shuffle(选项数, orderSeed + 题号 − 1)` 排列。自由练习按当次选项顺序取录音。两卷的限时选项位置经逐题检查，没有连续三题正确位置相同，也没有连续重复的两题或三题循环。

| 题型 | 题号 | 计时播放顺序 |
| --- | --- | --- |
| 任务理解、要点理解 | 72～82 | 提问、预读、对话、再次提问、作答 |
| 概要理解 | 83～87 | 独白、提问、逐个读编号和选项、作答 |
| 即时应答 | 88～98 | 发话、逐个读编号和答话、作答 |
| 综合理解 | 99～101 | 预读、对话、提问、作答。最后两题只播一次对话，分两次提问和作答 |

每份 `listen.mp3` 精确到 79,200,000 个采样点，合计 3,300 秒。先为报号、对话、短停顿、结束语和最后 90 秒检查留足时间，再按题型分配预读和作答时间。`timeline.json` 中的时间以秒计，精确到毫秒。`index` 是从 0 开始的整卷题位。`begin` 和 `end` 界定当前题，`preview` 和 `resume` 标明可预读的时段，`answer` 为作答起点，`review` 为结束语起点。`spoken` 为朗读片段总时长，包含句内停顿和片段首尾的短缓冲。试听键 `check` 沿用 [A 卷](../src/data/n1-timeline.json)。

## 合成与读音复核

[录音脚本](../scripts/voice-reserve.py)逐句生成 48 kHz 波形，归一化、滤波并降采样到 24 kHz。练习片段和整卷均从这些波形分别编码一次。对话两人交替发言，独白保持同一声音。即时应答的三个选项由同一位回应者朗读，避免依靠音色猜答案。

| 声音 | 相对音高（半音） | 语速 |
| --- | ---: | ---: |
| A | −0.8 | 0.97 |
| B | −5.0 | 0.92 |
| 旁白 | −2.7 | 0.955 |
| 报号 | −2.7 | 0.84 |

`--readings` 输出录音键、角色、原文和合成器预计读音。逐句检查后，可在 `READ_AS` 中限定到具体发言，填写原字、合成用表记和预期片假名。原字消失或预期读音不符时，脚本会报出对应的键。这样能把「五分」读成「ごふん」，把海岛对话中的「市場」读成「いちば」，也能区分「一行（いちぎょう）」和「一行（いっこう）」。改读只影响合成输入。读音核对以合成前端为准，未由日语母语者逐句听审语流重音和语气。

## 重建与验证

在项目根目录使用已装项目依赖的 Node.js 22.13+，Python 环境按[来信录音说明](travel-voice.md)配置。下列 `$py` 指向该环境的 Python 3.12。FFmpeg 优先使用系统命令，也可通过 [requirements.txt](../scripts/requirements.txt) 中的 imageio-ffmpeg 提供。

```sh
"$py" -B scripts/voice-reserve.py --readings
preview=$(mktemp -d)
"$py" -B scripts/voice-reserve.py --paper N1B --out "$preview"
"$py" -B scripts/voice-reserve.py --paper N1B --out "$preview" --verify
```

省略 `--paper` 会处理两卷。省略 `--out` 使用发布目录。合成脚本先写到临时目录，通过校验并确认原稿没有中途改动后才替换对应卷的文件。

```sh
"$py" -B scripts/voice-reserve.py
"$py" -B scripts/voice-reserve.py --verify
repeat=$(mktemp -d)
"$py" -B scripts/voice-reserve.py --out "$repeat"
diff -rq public/reserve-voice "$repeat"
```

`--verify` 仅读取现有文件，在内存中按原稿重新合成各句，再比对练习片段与整卷中的对应波形。SoundFile 和 FFmpeg 分别解码所有独立片段与两条长音轨。检查包括字节区间、共用录音、声道、采样率、有限值、音量、时间轴、选项顺序和静音区。波形误差按差值与参考信号的均方根之比计算，须低于 0.25，给两种独立的 MP3 编码留出余量。跨平台或更换声库、词典、编码器版本后，字节及波形可能变化。

## 发布复核

| 卷 | 录音键 | 独立片段 | 练习包字节数 | 计时版字节数 | 计时版朗读秒数 | 最大相对波形误差 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [B](../public/reserve-voice/N1B) | 229 | 212 | 8,238,216 | 10,391,064 | 1,880.038 | 0.1174 |
| [C](../public/reserve-voice/N1C) | 207 | 192 | 8,308,944 | 10,427,904 | 1,899.990 | 0.1166 |

两卷各有 19 段问句和 53 段口述选项。检查阶段均从第 3,203.028 秒开始。即时应答每题约有 12.5 秒作答，任务和要点理解约 30 秒，概要理解约 40 秒，综合理解约 50 秒。发布文件在 macOS arm64、Python 3.12.6、libsndfile 1.2.2 上重建两次，10 个文件逐字节一致，FFmpeg 9.0.2 和 SoundFile 0.14.0 解码通过。

## 手机端计时测试

[计时检查](../scripts/timing.mjs)默认测试 A 卷，`HIYORI_EDITION` 还可以指定 `N1B` 或 `N1C`。准备好最新的生产构建和 Playwright Chromium 后，逐卷运行以下命令。若已有本机静态服务器，可设置 `HIYORI_PORT` 指向服务端口，省略时脚本自行启动临时服务。

```sh
export HIYORI_MOBILE=1
export HIYORI_TIMING_DIR=$(mktemp -d)
for edition in N1 N1B N1C
do
  HIYORI_EDITION="$edition" node scripts/timing.mjs || break
done
```

每卷单独启动浏览器，初始答卷和历史成绩均为空。脚本从生产目录的资源清单找到该卷的题目与音轨，核对实际请求、计时录音字节和 B、C 卷逐题文稿。默认报告位置为 `docs/rework`，上例将报告写到临时目录。三份报告分别为 `timing.json`、`timing-N1B.json`、`timing-N1C.json`。

本次 390 × 844 触屏仿真中，A、B、C 卷均通过 110 分钟笔试、场间休息、55 分钟听解、刷新恢复、到期交卷和成绩去重检查。每卷检查 30 个题目起点、13 个预读时段和 30 个作答时段。脚本按原稿答案作答，三卷均为 101 题全对，计分 180 / 180。三卷使用虚拟时钟推进考试，浏览器实际解码音轨并跳转。完整收听均记录为 0 / 30，刷新后保持不变。此检查不覆盖真机连续播放 55 分钟、电池消耗或耳机听感。
