# 《沿途来信》移动应用

`mobile/` 是独立的 Capacitor 8 工程。普通网页和 PWA 仍用根目录的依赖与发布流程。原生版从安装包读取课件，默认不配置线上服务。开发包名暂用 `io.github.sameliya.hiyori`，桌面图标名为「日和日语」。正式签名前应换成已登记的应用标识。

## 制作和复核离线包

在仓库根目录使用 Node.js 22.13 或更新版本。原生资源同步和测试使用 `tar` 与 ImageMagick 7 的 `magick` 命令，请确保它们位于 PATH。根目录已经产出当前 `dist/` 时，可跳过前两行。

```sh
npm ci
npm run build
npm --prefix mobile ci --ignore-scripts
npm --prefix mobile run stage
npm --prefix mobile run check -- --stage
node --import tsx --test tests/native-shell.test.ts
```

`stage` 通过 `scripts/release-files.mjs` 从当前入口和下载清单确定发布文件，核对发布版本、脚本和样式摘要、课件内容摘要及清单标注的长度。在 `mobile/www/` 的入口中，`native-bridge.js` 会先于业务代码加载。旧版资源、源码映射、服务工作线程和网页启动器不进原生包。原始 `dist/` 保持不变。移动版沿用现有课件和音频，使用本地地址，不需要额外下载或 CDN。

移动版 `credits.txt` 保留原有署名并附加锁定的 Capacitor 直接运行依赖版本和许可证原文。实际签名包中的平台传递依赖仍需随发行构建核对。

`check` 单独运行会做类型检查、模拟原生插件、校验发布清单和平台模板。加上 `--stage` 后，还会逐个核对 `www/` 与当前发布版本、构建配置和桥接代码是否一致。根目录重新构建或功能开关变化后，需要重新执行 `stage`。若上次生成目录中混入手工文件，脚本会停止覆盖。

## 在具备平台工具链的环境中同步

```sh
export HIYORI_APP_ID=io.github.sameliya.hiyori
npm --prefix mobile run sync -- android
npm --prefix mobile run sync -- ios
```

可只执行目标平台的一行。脚本会先打包，再视需要创建工程，最后同步课件和插件。包名不同的现有平台工程会被保留，脚本会提示先移走。生成的 `android/`、`ios/`、`www/`、`.build/`、`capacitor.config.json` 和 `node_modules/` 都不进入版本库。构建参数在 [config.mjs](../mobile/scripts/config.mjs)，模板调整在 [templates.mjs](../mobile/scripts/templates.mjs)。工程同步机制和可配置项见 [Capacitor 安装流程](https://capacitorjs.com/docs/v8/getting-started)及[配置说明](https://capacitorjs.com/docs/v8/config)。

### 图标与启动画面

`sync` 在同步原生项目时运行 [artwork.mjs](../mobile/scripts/artwork.mjs)。两端使用同一个 [Blender 小晴模型](../models/icon/icon.blend)。适配过程只读取本地成图，开发机无需安装 Blender。

- iOS 直接使用 [1024 像素 RGB 原图](../mobile/art/haru-1024.png)，启动画面沿用模板中的三个像素规格相同的图槽。
- Android 根据模板尺寸适配五档普通、圆形和自适应图标，保留自适应图标边缘的裁切余量，同时更新横屏、竖屏和默认启动资源。系统启动主题复用当前应用图标。
- 两端启动画面均取 [留边版图标](../public/icons/hiyori-maskable.png)，圆形裁切后居中放置，底色与应用一致。普通图标使用 [标准版构图](../public/icons/hiyori-512.png)。

脚本只更新锁定版 Capacitor 自带的默认资源或上次同步后未改动的输出。每个平台的生成记录位于 `mobile/.build/artwork-*.json`。手工修改、删除及符号链接会保留并提示。单独运行 `node --test mobile/tests/artwork.test.mjs` 会用临时模板副本核对尺寸、颜色通道、重复同步和自定义资源保护，不接触现有平台工程。

### 本机提醒和声音

「设置 → 旅途提醒」只在原生插件可用时出现。三个开关独立，初始关闭。只有用户主动开启才申请系统通知权限。通知选择和去重记录仅存本机，导入学习存档不会使另一台设备获得授权。

| 提醒 | 排期依据 | 点按后的去处 |
| --- | --- | --- |
| 次日回电 | 完成值班交接后 24 小时，已回电则撤销 | 对应章节的替林值班 |
| 七天后的小纸条 | 有纸条的车站首次通关后 168 小时，已交首答则撤销 | 该站的七日纸条 |
| 今日回想 | 共享 FSRS 知识节点与未映射卡片的实际到期时间 | 今日回想 |

只安排一次性提醒，每类按本地日期合并，每天最多一次。21 时至次日 9 时到期的任务顺延到 9 时。系统中最多提前排 32 条，保存学习进度、回到前台及变更开关时重新核对。仅撤销本应用标记的提醒。正在受限考试或存档锁定时，点通知不会强行切换页面。

Android 使用低优先级通知渠道，禁用精确闹钟，并在合并清单时移除插件附带的精确闹钟权限。省电策略和用户系统设置会影响送达时间。详见 [Capacitor 本地通知](https://capacitorjs.com/docs/v8/apis/local-notifications)及 [Android 清单合并规则](https://developer.android.com/build/manage-manifests)。

原生轻振沿用「旅途声音 → 答题时轻振」。切后台会停掉配音、背景音、计时听解和录音，撤回尚未完成的播放请求。返回前台不续播，用户需要主动再次播放。录音用途说明和麦克风权限随工程生成，录音入口仍由用户点按。相关接口见 [App 生命周期](https://capacitorjs.com/docs/v8/apis/app)与 [Haptics](https://capacitorjs.com/docs/v8/apis/haptics)。

## 可选的 HTTPS 服务和账号推送

以下域名仅作格式示例。正式构建应指定自己的服务地址，并且只开启已在服务端配置的项目。构建、核对和同步时要使用同一组环境变量。

```sh
export HIYORI_SERVICE_URL=https://example.invalid/api/
export HIYORI_FEATURES=cloud,pilot,coach,pronunciation,push
export HIYORI_GOOGLE_SERVICES=/absolute/path/to/google-services.json
```

- 地址必须以 `https://` 开头，路径以 `/api/` 结束。只打包公开服务地址和功能开关，禁止放入鉴权凭据、查询参数或片段。取消两项服务变量后恢复仅本机模式。
- `pilot` 可单独开启，`coach`、`pronunciation` 和 `push` 依赖 `cloud`。服务端的 `HIYORI_NATIVE=1` 为 `capacitor://localhost` 和 `https://localhost` 放行请求来源。推送设备接口还需要服务端开启 `HIYORI_PUSH=1`。
- Android 远程推送使用与应用包名匹配的 Firebase **客户端**配置，脚本仅把它复制到被忽略的 `android/app/`。按 [Firebase Android 初始化说明](https://firebase.google.com/docs/cloud-messaging/android/get-started)关闭首次自动注册和 Analytics 收集，用户同意后再注册。
- iOS 远程推送由脚本生成 APNs 成功及失败回调。还需在 Xcode 为对应签名目标启用 Push Notifications 能力。接入步骤见 [Capacitor 推送文档](https://capacitorjs.com/docs/v8/apis/push-notifications)。APNs 签名密钥与 Firebase 服务账号由推送服务管理。
- 远程开关只在已登录并启用推送的设备上显示。用户同意后，客户端先监听注册结果，再用登录会话向 `PUT /api/push/device` 发送 `{platform, installation, token}`。更换令牌会复用本次授权的随机安装编号，令牌不会写入网页存档。关闭时注销系统注册并向 `DELETE /api/push/device` 发送 `{installation}`，离线失败则在恢复网络或回到前台后重试。退出账号后由服务端随会话清除绑定，更换账号需重新选择。
- 推送点击可选携带 `data.route`，仅接受 `today`、`review`、`journal`、有效章节的 `duty/<id>` 和已有纸条的 `transfer/<day>`。不处理外部网址。

## 本地编译和成品检查

2026 年 12 月 29 日验证了两个平台的编译。原生默认包内置全部课件，没有配置后端地址。以下命令从项目根目录执行，前提是已经完成对应平台的同步。

- Android 使用 JDK 21、Gradle 8.14.3、Android SDK 36，最低 API 24。Debug 使用本地调试签名，Release 未签名。调试证书只用于测试，不作为正式上架密钥。
- iOS 使用 Xcode 26.3 和 iOS Simulator SDK 26.2，最低目标 15.0，产出同时包含 arm64 和 x86_64 的模拟器应用。构建未签名。解压出的 `App.app` 只适用于模拟器，不能安装到 iPhone。

```sh
(cd mobile/android && ./gradlew :app:assembleDebug :app:assembleRelease)
xcodebuild -project mobile/ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath .scratch/ios-derived \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
ditto -c -k --keepParent --norsrc --noextattr \
  .scratch/ios-derived/Build/Products/Release-iphonesimulator/App.app .scratch/Simulator.zip
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify mobile/android/app/build/outputs/apk/debug/app-debug.apk
python3 -B mobile/scripts/verify-package.py \
  mobile/android/app/build/outputs/apk/debug/app-debug.apk \
  mobile/android/app/build/outputs/apk/release/app-release-unsigned.apk .scratch/Simulator.zip
```

[成品验证脚本](../mobile/scripts/verify-package.py)会读取 APK 和模拟器 ZIP 内的实际文件，逐个比对 `mobile/.build/release.json` 的摘要，并核对应用标识、可执行文件、模拟器目标以及不应随包分发的私有文件。可仅传入本次构建的平台。若重新暂存了不同版本，请用同一版清单核对相应成品。

触屏体验通过两种手机浏览器环境检查，原生插件使用替身。本轮没有启动模拟器、安装到设备、申请真实权限、投递提醒或使用音频设备。上架前仍需在签名测试包核对系统权限、前后台恢复、通知撤回、跨账号隔离和媒体中断。真实远程送达还依赖服务端投递配置。

## 试发一条账号提醒

本机复习提醒由系统在设备上安排。可选的远程通道只支持向指定账号下已主动订阅、会话仍然有效的设备发一条「今日回想」。消息不含姓名、答题结果、正文或语音。它不会检查云端密文中的到期时间，也不会定时扫描学员。服务器不提供网页群发接口。

[投递适配器](../server/push.mjs)使用 [Apple 的 APNs HTTP/2 接口](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns)与 [FCM HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api)。设备令牌和服务端授权凭据各有用途，不要互相替换。APNs 令牌按十六进制字节处理，遵循 [Apple 关于可变长度设备令牌的说明](https://developer.apple.com/library/archive/documentation/NetworkingInternet/Conceptual/RemoteNotificationsPG/HandlingRemoteNotifications.html)。

- 账号服务和试发命令使用同一个私有 `HIYORI_DB`，均启用 `HIYORI_PUSH=1`。给命令提供一个有试发授权的账号编号 `HIYORI_ACCOUNT`，不要使用恢复码或匿名内测标识。
- iOS 由服务端密钥管理器提供短期 `HIYORI_APNS_TOKEN`、与安装包一致的 `HIYORI_APP_ID` 和 `HIYORI_APNS_ENV`。环境只接受 `sandbox` 或 `production`，两者不能混用。
- Android 由可信服务端提供 `HIYORI_FCM_PROJECT` 和短期 `HIYORI_FCM_ACCESS_TOKEN`。命令自身不申请或续期云端密钥。

`npm run service:reminder` 默认只统计当前账号有效订阅与具备投递配置的数量。显式加上 `-- --send` 才会向对应平台提交。相同设备相隔不足 24 小时会跳过，超时也保留本轮尝试，避免重复打扰。已撤销的绑定不会再次发送。测试使用替身，未向 APNs 或 FCM 实际投递。
