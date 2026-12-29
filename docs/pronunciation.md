# 跟读时的日语发音评估

本机回放和音高对照始终可以单独使用。学习者完成录音并展开「日语发音评估」后，先核对参考句。只有点击「同意并发送这一次」，应用才把当次录音和这一句文字发往自托管服务，由服务转交微软 Azure Speech 做有参考文本的日语朗读评估。每次重录、切换原句或账号，都需要重新确认。

## 使用时机

- **按原句跟读。** 可查看整句准确度和本次返回的流利度、完整度、综合分。展开「逐词对照」查看分词和可能的漏读、多读或发音模糊处。分词有差异时先回听原句，再判断是否需要重录。
- **自主改写、自由表达。** 改动过的信息可能被标成与原文不符。此时请用本机回放和自查。评估不判断回答的意思是否正确，也不代替课堂任务或 JLPT 成绩。
- **录音较长。** 本地仍可录到 90 秒。在线评估只接受最长 30 秒的完整录音和不超过 240 个字符的单行日文。超出时可分成短句重录，应用不会擅自截取或分次上传。
- **设备暂停。** 页面隐藏、页面退出或原生应用暂停时，跟读组件会结束当前录音并释放轨道，迟到的麦克风授权也会被丢弃。评估停止等待，返回页面不会自动再发。发送之前可以取消，已交给服务器的内容无法撤回。

## 评估依据和限制

微软[发音评估语言表](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=pronunciation-assessment#pronunciation-assessment)和[对应的微软文档源表](https://raw.githubusercontent.com/MicrosoftDocs/azure-ai-docs/main/articles/ai-services/speech-service/includes/language-support/pronunciation-assessment.md)列出日语 `ja-JP`。服务端按[短音频 REST 文档](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short)设置专用的 `Pronunciation-Assessment` 请求头，采用 `Word` 粒度、`HundredMark` 刻度和 `Comprehensive` 维度，启用与原文比对的 `EnableMiscue`。

| 页面内容 | 数据来源 | 缺失时的行为 |
| --- | --- | --- |
| 准确度 | 第一候选的 `AccuracyScore` | 整次结果不可用，提示学生自行对照 |
| 综合、流利度、完整度 | `PronScore`、`FluencyScore`、`CompletenessScore` | 逐项隐藏，不推算 |
| 逐词对照 | `Words` 中的 `Word`、`AccuracyScore` 和 `ErrorType` | 没有逐词数据时只给出整句指标。漏读词不显示虚构的发音分 |

微软[发音评估说明](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment)将韵律评估限定于 `en-US`。日语请求不启用此选项，界面也不宣称能诊断日语高低音、重音或音素。词级标签只引用上游明确返回的结果。若只收到语音识别文本或识别置信度，应用不给发音分。现有[音高曲线](../src/ui/PitchPlot.tsx)只比较本地声音的相对走势，图上数据不参与线上评估。

## 自托管设置

当前适配器面向 Azure 公有云的 Speech 资源。以下两个变量都在服务端配置。缺少配置或资源域名不符合约定时，该功能关闭。密钥请用部署环境的秘密配置注入，禁止放到前端、静态包和版本库中。

| 环境变量 | 值 |
| --- | --- |
| `AZURE_SPEECH_ENDPOINT` | Azure Speech 的资源根地址，例如 `https://your-resource.cognitiveservices.azure.com`。不附带端口、路径、参数及访问密钥 |
| `AZURE_SPEECH_KEY` | 该 Speech 资源的服务端订阅密钥 |

[站内接口](../src/services/api.ts)负责当前账号会话。[处理器](../server/pronunciation.mjs)由宿主注册，入口为 `POST pronunciation/assess`。先启用账号认证、请求限流和 2 MiB 的 JSON 请求体上限，再开放此路由。请求体严格限定为 `consent`、`reference`、`wav` 三项，其中同意值须为布尔值 `true`。[客户端](../src/services/Pronunciation.tsx)在本机离线解码、重采样并合并双声道。[两端共用的格式检查](../src/services/pronunciation-contract.mjs)只接受规范的单声道 16 kHz PCM16 WAV，含 44 字节文件头和一个音频数据段。30 秒共 960,044 字节，加上 Base64 编码后约 1.28 MB。静音、附加块、损坏文件和非规范编码会被拒绝。

服务端把 UTF-8 的参考文本及评估参数编码进专用请求头，音频通过二进制请求体传送。请求只发到配置的资源主机，不转发用户登录令牌，不跟随重定向，不自动重试。上游调用 15 秒超时。返回时仅保留所需的分数、词和逐词标签。上游原始错误、请求头和整段识别稿不回传。

## 数据使用与验证

录音仅供本次跟读使用。点「清除本次录音」可清除本页录音和本次结果。本站适配器不把录音、参考句、识别稿或评分写入数据库、学习记录、备份或分析事件。部署方还需关闭网关、代理和监控对该路由请求体、响应体及敏感请求头的采集。正式开放前请确认资源区域、供应商的数据处理条件与用户告知内容。使用者应避开个人信息和他人的声音。

在仓库根目录运行以下命令可核对单次同意、数值转换、取消、格式、上游参数及错误处理。

```sh
node --import tsx --test tests/pronunciation.test.mjs
```

测试只使用课程文本、构造的数字数组和注入的 HTTP 替身。没有采集或播放声音，也没有请求真实供应商。它能核对数据和流程约定，不能评价真实识别质量、设备编解码兼容性或地区可用性。
