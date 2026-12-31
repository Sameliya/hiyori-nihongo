# 可选的账号和内测服务

静态站、PWA 和原生离线包都能独立学习。默认没有后台入口，客户端不会尝试注册账号、提交答案或发送录音。若运营者启用服务，用户还要分别选择参加内测、开启云同步、启用推送，或为当前一次批改、发音评估确认发送。任一选择都不能替代其他选择。

## 家庭内网

当前 Mac 的内网模式使用[飞牛 PostgreSQL 和 D4C 范读](homeops.md)。`npm run homeops` 在本机提供同源网页和 API。独立服务使用 `HIYORI_DB=homeops`。普通应用账号只读写业务数据，迁移通过本机 HomeOps 工具单独执行。下文的 SQLite 命令供独立开发和临时验证。

## 用一台开发机验收

运行时使用 [Node.js 内置 SQLite](https://nodejs.org/api/sqlite.html)，项目要求 Node.js 22.13 或更高。在仓库根目录构建一次，再启动同源版本。

```sh
npm ci
npm run build
export HIYORI_DB="$PWD/.scratch/service/hiyori.sqlite"
export HIYORI_PORT=5497
HIYORI_NO_OPEN=1 npm start
```

在手机浏览器模拟环境中打开 [本机版](http://127.0.0.1:5497/)。测试数据写入单独的数据库。服务只监听回环地址，不能直接用这个地址招募外部手机。请用固定端口，避免换端口时误把新站点当成原存档。

1. 用「个人菜单 → 设置与 AI」打开内测。先选仅本机，再退出。后台登记数应保持为零。接着明确同意自动回传，完成第一次连接。另一终端设置同一个 `HIYORI_DB` 后运行 `npm run pilot:report` 查看汇总。退出后检查登记数回落。汇总不会通过网页公开。
2. 在「个人菜单 → 备份与恢复」创建账号，单独保存恢复码。登录后先写一条笔记，点击「核对并同步」。用另一份独立浏览器存储登录同一账号，核对再选择内容。不要把恢复码写进工单、录屏或代码。
3. 两边各改一个不同的站点记录，确认能合并。再同时改同一份笔记，确认界面要求选择，并能取回最近一次被替换的副本。自动同步按设备开启。导入完整 JSON 会暂停该设备的自动同步并要求重新比对，避免误传另一个人的手帐。
4. 断网退出会移除本机账号凭据，保留只可注销该次会话的回执。重新联网或下次打开应用时补办注销。若永不重连，远程会话和提醒绑定最长保留到会话过期。需要彻底移除服务端账号时，联网登录、输入恢复码并明确确认删除。账号删除不清除本机学习进度，也不代替匿名内测的退出。

## 部署方式

静态资源和 API 可用同一个 HTTPS 域名。将服务进程的工作目录设置在仓库根目录，限制进程用户和数据库目录权限。数据库、WAL、密钥文件及私有日志放在网站目录之外，确保磁盘持久化。建议先用单个进程和一份本地数据库进行小规模内测。

```sh
export HIYORI_DB=/srv/hiyori-private/study.sqlite
export HIYORI_ORIGIN=https://study.example.org
export HIYORI_SERVICE_PORT=5191
npm run service
```

示例域名需替换为实际站点。进程只在 127.0.0.1 上提供 API。入口代理负责 HTTPS、请求体大小限制和超时，替换任何外来 `X-Real-IP` 值，避免凭据、IP、请求体、录音、个人答案进入访问日志或错误追踪。域名根目录部署可参考以下 Nginx 片段，证书、静态文件根目录、压缩及缓存策略另行配置。

```nginx
location ^~ /api/ {
    access_log off;
    client_max_body_size 11m;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Host $host;
    proxy_set_header Cookie "";
    proxy_read_timeout 65s;
    proxy_cache off;
    proxy_pass http://127.0.0.1:5191;
}
location ~ ^/data/catalog-[0-9a-f]{16}\.json$ {
    add_header X-Hiyori-Services "pilot,cloud";
    try_files $uri =404;
}
```

上面的响应头只列出真正可用的功能。目录带内容指纹，已有用户可能仍持有缓存。若部署时要固定开关，可通过 `VITE_HIYORI_SERVICES=pilot,cloud npm run build` 生成专用版本，并同步更新返回头。默认构建仍是离线版。子目录部署时把相应的 `<前缀>/api/` 映射到后端的 `/api/`。原生壳只接受打包时指定的 HTTPS 地址，详见[原生打包说明](mobile-shell.md)。

| 服务开关 | 默认行为 |
| --- | --- |
| `HIYORI_DB` | 不指定时，`npm start` 只提供课件与原有本机伴学转发。指定后，自动创建所需表并启用内测和账号能力 |
| `HIYORI_PILOT=0` | 关闭内测接口。结束试验时须预留补传和退出时间 |
| `HIYORI_CLOUD=0` | 关闭账号、云存档、推送绑定及依赖账号的批改和评估 |
| `HIYORI_NATIVE=1` | 独立服务额外允许配置中固定的 iOS、Android 本机源 |
| `HIYORI_PUSH=1` | 允许已登录且同意的设备注册令牌。服务不会自行群发 |
| `HIYORI_CALLS_PER_USER`、`HIYORI_CALLS_PER_DAY` | 批改、发音各自默认 12 次/账号/UTC 日、100 次/站点/UTC 日。无效输入、超时也占用预算。设为 0 可关闭 |
| 批改和评估供应商 | 未配置时入口不出现。[写作配置](coach.md)和[日语发音配置](pronunciation.md)独立，不把服务端密钥写进 Vite 或原生资源 |

服务定期清理过期的记录。显式清理命令是 `npm run service:purge`，手动操作前应核对目标数据库。真实内测还要准备服务说明、撤回渠道、数据保留及备份清除规则。参与者不会因为打开产品而自动入组。

## 接口与分离边界

| 路径 | 用途与限制 |
| --- | --- |
| `POST/DELETE pilot/record` | 单独的随机写入凭据与删除回执，32 KiB 上限，不读取学员账号，见[内测口径](pilot.md) |
| `POST account/new`、`POST account/login` | 只上传恢复码中的登录凭据。服务端存其摘要与随机账号编号。会话有效期 30 天，每账号最多 10 个会话 |
| `DELETE account/logout`、`DELETE account/revoke`、`DELETE account/delete` | 当前会话退出、离线补注销、登录后再次验证凭据并删除该账号及其关联数据 |
| `POST save/read`、`PUT save` | 依版本读取变更、按预期版本原子写入。只存当前版本各分块密文，单账号合计不超过 10 MiB |
| `PUT/DELETE push/device` | 登录设备注册、刷新或撤销本次安装的推送令牌。会话过期、退出及删除账号时解除 |
| `POST coach/writing` | 本次练习文字和课号，不保存请求原文或结果 |
| `POST pronunciation/assess` | 本次明确同意的参考句与不超过 30 秒的录音，HTTP 上限 2 MiB。服务不保存语音文件 |

服务器向客户端发放短期随机会话，客户端通过授权头发送，禁用跨站凭据、请求重定向和 API 缓存。只有显式授权的一项服务收到相应凭据。登录密钥与内测回执不同。部署约束可参阅 [OWASP 会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)和[接口服务保护](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)。

## 云存档和冲突恢复

起点选择与定级站号随用户偏好保存。入门小组、旧站通关凭据和过关小测随学习记录保存。入门与小测按站合并，不把两个设备对同一题的不同进度拼成一份答卷。老版本第一次恢复时，涉及升级的分块都会随下一次增量存档送出，涵盖只有新旧分流标记变化的情况。见[迁移测试](../tests/station-flow.test.ts)。

恢复码含两个独立随机值。第二部分只用于在浏览器导入不可导出的 AES-GCM 密钥。登录会话与密钥放在当前设备 IndexedDB，不放进手帐、网址、内测或普通 JSON 文件。每个分块先压缩再由 Web Crypto 加密，账号和分块序号参与校验。服务端仍可见版本、分块编号、密文长度、更新时间，以及用户选择注册的推送令牌。运行中的页面需要能解密数据，托管页面和前端脚本本身仍须可信。

- 同步范围含昵称、草稿、笔记、已完成与未交试卷、复习、剧情、编辑部和任务进度。个人模型配置与密钥、聊天、伴学输入框、声音偏好、本机操作日志、录音和内测不随云存档传输。
- 现有 37 个分块保持原有顺序。小测和 N1 加练与课内举证共用一个分块，按题目独立合并。旧存档中如果有从草稿迁入的记录，下一次上传会在同一个版本内同时更新旧草稿和新记录所在的分块，避免第二台设备读到两个不同答案。迁移完毕后恢复常规增量上传。
- 读取上次共同版本后，只传有变化的加密分块。两端改了不同记录可合并，同一场考试分别交卷、同一张成绩单、同一条笔记或同一知识点有不同改动时暂停。界面选择的是整本手帐，确认前应先导出需要保留的内容。
- 本机保留一个加密的替换前副本。未完成的替换不会覆盖旧副本。取回会暂停自动同步。账号退出、删除账号或清除站点数据都会移除这台设备上的副本。更新系统时间、重复点击、网络中断都不能跳过版本比较。
- 云存档与完整备份用途不同。完整 JSON 仍可能含个人模型设置及聊天。丢失恢复码后不能靠后台解密。建议学习者同时保留有口令的完整备份。
- 应用没有后台运行时，网页不会定时同步。回到前台后会尝试续传。浏览器清理本机存储或离线卸载之前尚未上传的进度无法从服务端恢复。

## 验证和留存统计

`node --test tests/services.test.mjs tests/pilot-server.test.mjs` 使用内存数据库。移动端测试在每个场景启动临时回环服务，使用独立测试档。详见[双设备测试](../tests/core/cloud.spec.ts)、[内测回传测试](../tests/core/pilot.spec.ts)和[存档测试](../tests/cloud.test.ts)。这些结果只验证软件行为。内测样本须由实际招募并同意的参与者产生。
