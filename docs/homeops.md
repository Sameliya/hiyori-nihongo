# 在家庭内网使用日和日语

这台 Mac 上的项目可以直接使用 D4C 的 AivisSpeech 和飞牛的 PostgreSQL。HomeOps 手册中的接入说明分别为 `KB-48F52B00630D` 和 `KB-AVALON` 的「飞牛应用数据库」。本项目只启动自己的网页和 API，不管理两台主机上的服务。

## 启动

进入已配置客户端的 Mac 用户账户，在仓库根目录执行以下命令。

```sh
npm run homeops:check
npm run build
npm run homeops
```

打开[本机手帐](http://127.0.0.1:5188/)。这个入口只监听本机回环地址。按 Ctrl+C 停止网页服务。使用同一浏览器和端口可以接续原有本机进度。两种模式互换后刷新页面即可。本机版会核对课程目录的响应头，离线时沿用缓存。静态站、GitHub Pages 和离线包仍可独立使用。

- `npm run homeops:check` 只读核对数据库角色、TLS、迁移版本、三种音色和课件目录。未初始化的新库先核对下方「数据库迁移」。
- `npm run homeops` 使用已构建的前端，通过同源 API 提供账号、内测和范读。账号同步与内测仍需用户各自同意。只接数据库时，可运行 `HIYORI_SPEECH=0 npm run homeops`。
- `npm start` 在未配置数据库时保留静态模式。`HIYORI_DB=homeops` 也适用于原有的网页启动、独立 API、统计和清理命令。明确指定 SQLite 文件时仍使用该文件。两种存储相互独立，不会擅自搬迁或复制旧用户数据。
- 本机客户端和私有配置位于用户家目录。请使用已获授权的 Mac 身份。网页、分发包、日志和仓库里都不需要连接口令、客户端证书或私钥。连接失败时检查网络、客户端状态和账号权限。

## 日语范读

在课程的「跟读」里选「自动」、にせ、コハク或まお。常速为 1.0，慢速为 0.8。只有点「听范读」才会请求音频，切换选项不会发声。词卡、例句、单句对话、阅读正文和参考表达也能按需获取范读。连播、考试和需要核对完整收听范围的环节使用发布包内的 AivisSpeech 录音。

1. 精确匹配的录音包不可用时，浏览器只发送课件编号、语速和可选音色。编号取自原始语音键的 UTF-8 SHA-256。接口为同源 `POST /api/speech/clip`，请求中的 `id` 为 64 位小写十六进制，`speed` 为 1 或 0.8，`voice` 可选 `nise`、`kohaku`、`mao`。接口拒绝任意文本和携带账号令牌的请求。
2. [服务器目录](../server/speech-library.mjs)只接收已编入课程并有校读来源的内容。每次构建后，服务端应能读取同一版的 `public/library.json` 和 `content/voice-day1.json` 至 `voice-day10.json` 及 `content/course-pronunciation.json`。100 站共 3,590 个唯一语音键。相同语音键复用一条记录。
3. [Python 合成程序](../server/aivis.py)复用本机 `~/.local/bin/homeops-aivis` 的 Python 请求函数和双向 TLS 配置。旁白用 nise，角色按课件分配。长文分句，每段最多 100 个字符。缓存键包含原文、校读文本、引擎和音色版本、风格编号、音色与语速。
4. 合成前先查飞牛的缓存。相同请求共用一次处理，跨进程的缓存缺失也会在轮到合成时再查一次。后端逐段核对 WAV 头、44.1 kHz 单声道 16 位 PCM、有效帧、非静音和文件摘要。断开的长文可以复用已完成的句子。返回的 `X-Hiyori-Speech-Cache` 为 `hit` 或 `miss`。
5. 浏览器在内存中保留最近的少量录音。课内范读优先读取指定音色和语速的发布版 MP3，缺失或无法解码时再按编号请求 WAV。D4C 暂不可用时，后端仍可使用飞牛上已缓存的版本。客户端离线、超时或解码失败时，优先按音色和语速查找课件中的 AivisSpeech 录音。合成好的慢读按录制速度播放。未缓存的长文首次准备可能超过手机的等待时间，可提前备好。声音和音高的自动检查不能替代母语者审听。

### 全站录音

`npm run audio:plan` 统计全部发布条目。`npm run homeops:batch` 在本机核对录音清单、模型版本和分句索引。加上 `-- --apply` 后串行合成缺项，既有可用缓存会保留。离线包还包括题库、词表、编辑部与支线。批量清单不扩大网页可请求的 3,590 个课内编号。详见[装配与静音校验](voice.md)。

### 提前准备一站

第一条命令只列出编号和选项。加 `--apply` 才会合成缺少的句子。可按 `--id` 指定一个编号，也可按站号和类型选取。重复运行会复用缓存。输出包含选取数、首次合成数、命中数、总音长和失败编号，不会自动播放。

```sh
npm run homeops:speech -- --day 12 --kind conversation
npm run homeops:speech -- --day 12 --kind conversation --apply
npm run homeops:speech -- --day 1 --kind speech --voice kohaku --speed 0.8 --apply
```

## 数据库迁移

应用库为 PostgreSQL 18.7 的 `ja_learning`。迁移脚本调用 `~/.local/bin/homeops-db pg --migrate --sql`，通过标准输入提供 SQL。迁移在事务中进行，记录版本和内容摘要，同一份脚本可重复执行。后续变更请新增按序编号的 SQL 文件，已应用的版本若被修改会停止执行。

```sh
npm run homeops:migrate
npm run homeops:check
```

运行期的 [Python 连接](../server/avalon.py) 通过当前 Mac 的 HomeOps Python 环境和 `homeops_db.connect('pg')` 使用普通账号 `ja_app`。启动时核对目标库、用户、TLS 和迁移摘要。数据库配置有误时启动会报错，不会另建本地账号库。账户、会话、计额与内测写入使用短事务。语音合成使用单独的连接和锁。

| 表 | 保存内容 |
| --- | --- |
| `accounts`、`sessions`、`revocations` | 账号凭据摘要、短期会话和注销凭据摘要 |
| `parts` | 客户端已加密的存档分块与版本。最多 64 块，保留原来的冲突检查 |
| `devices`、`push_latest`、`usage` | 设备绑定、最近提醒时间和调用额度。接入不会自动开启推送 |
| `pilot_records`、`pilot_erased` | 匿名内测记录和退出凭据的短期摘要，不与账号关联 |
| `speech_cache`、`speech_clips` | 已核验的分句音频、模型版本、时长、摘要和句序。不存放学习者录音 |
| `hiyori_migrations` | 迁移记录。应用账号只能查看 |

只读检查不创建业务数据。`npm run homeops:verify` 会用两条普通连接创建一次性测试数据，核对并发写入、冲突、增量读取、重复提交、撤销、内测退出和事务回滚，最后清理自己的测试数据。该命令不发送提醒。

需要停用接入时，停止本机网页进程后按原方式启动静态站。已有数据留在原库中。备份与故障恢复按 HomeOps 手册处理，应用不执行删库、重建实例或网络变更。
