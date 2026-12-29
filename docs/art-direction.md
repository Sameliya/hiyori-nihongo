# 《沿途来信》手机手帐与微缩场景

[可编辑工程与重建命令](../models/README.md) · [各地故事和取材](letters.md) · [素材与许可](../public/credits.txt)

首页是一本随旅程翻页的手帐。第 1 站在博多替旅人找车票，第 2 站在旅舍取伞，第 7 站听客人改点的餐。每次委托完成，玩家会留下一张照片和一句日语。回到熟悉的场景时，可以先靠画面想起当时的话，再翻看原句、译文和范读。

## 同一幅画，三种用法

| 手机页面 | 画面承担的任务 | 保持可操作的部分 |
| --- | --- | --- |
| [手帐](../src/pages/Journal.tsx) `#journal` | 用站点照片、地点和手写标题交代今天要做的事 | 翻页、目录、委托和课程入口都是按钮。标题用[地点和当日任务](../src/story/headlines.ts)引出主线。当前站点照片、首页的主按钮、今日回想都支持单手点选 |
| [委托](../src/adventure/Scene.tsx) `#adventure/2` | [旅舍玄关](../public/postcards/letter-rain.webp)里三把伞的位置和颜色是线索 | 原生按钮覆盖三把伞，文字标明颜色，读屏顺序固定。改变模型或相机后核对[触控区](../src/adventure/adventure.css)的 24.5%、50%、75.5% 三个横向中心 |
| [相册](../src/story/Photos.tsx) `#photos` | 保留首次委托时的场景，学习者可以再次尝试回忆 | 左右滑动翻页，也能用上一张、下一张和已收下的照片列表。纵向手势留给滚动 |

[100 张站点照片](../src/story/chapters.ts)由 17 个章节场景、两处专用近景和 81 处独立场景组成。相册复用站点图片。海边列车与小晴另外放在手帐里。把人物和道具移到构图边缘前，先确认手帐小相框的裁切和委托里的完整画面都看得清。

## 建模与纸面

- **场景**。先用 Blender 几何搭出房屋、树木、交通工具和生活用品，再用正交相机取景。以 [飞驒早市](../models/letters/hida.blend)、[五箇山](../models/letters/gokayama.blend)、[横滨](../models/letters/yokohama.blend) 为例，应从屋顶、摊架、街道和人物正在做的事辨认环境。人名、店家和来信为故事创作，地图按学习需要取舍比例。
- **水彩效果**。[pigment](../models/letters.py) 将表面法线与固定方向的点积分成明、中、暗三档，在物体表面叠加程序噪声，用 Freestyle 画出轮廓。薄物体在出图前用 [bevels.py](../models/bevels.py) 校验倒角后的三角形面积，必要时减小倒角。改动共用材质时，同时看远景和[回信小物](../public/mementos/piece-hida.webp)的缩小效果。
- **纸面**。[journal.css](../src/pages/journal.css) 用暖白纸底、墨棕正文、朱红邮戳、浅色纸签和横线组织层次。手写标题用霞鹜文楷子集，课程正文按中日文选用本地字体，注音与译文可以重新排版。正文、题干和选择状态都保留为网页文字。
- **图标**。站内页眉的日出标识来自 [Emblem.tsx](../src/ui/Emblem.tsx)。安装到手机主屏时使用[独立的正交角色工程](../models/icon/icon.blend)导出的 [PNG](../public/icons)，其中可裁切版为系统遮罩留出边缘。界面图标使用 Lucide，假名笔顺使用 KanjiVG。

## 前两章的动作

四位旅伴的五帧表情按「平时、倾听、开心、担心、释然」排列。镜头和光源固定，动作由眼睛、嘴角、耳朵和上身姿势变化表现。人物在发话之后才以合适的表情回应。交票前只出现小晴，车窗与过道不会暴露哪边是田中。

车座、伞架、庭院和木盘的落点按图片比例定位。手指经过时只预览，松开后才执行。拖出目标或系统取消触摸时保留原来的答案。找猫要把光圈放到正确位置，摆餐要在木盘上核对最后的数量。物件都保留了文字、点选和键盘操作。

## 来信、回信与收藏

[来信地图](../src/story/Postmap.tsx) `#postmap` 把 17 处寄信地点归为 7 组。九州、冲绳、西日本、中部、关东、青森和北海道各有一枚可按的地标。相邻城市共用一个入口，下方逐一列出信件。底图保持 7∶8，地标中心沿用 [Blender 投影坐标](../src/data/postmap.json)，[点按区](../src/story/postmap.css)各为 46 × 46 CSS 像素。移动岛屿或相机时一起更新底图和坐标。

[回信桌](../src/story/ReplyBoard.tsx) `#letters/1` 用 17 张透明图集装下 67 件道具。每张 3 列 2 行，每格 256 × 256 像素。物件按原选项序号从左到右、从上到下排列，选项洗牌后仍按原序号取图。空格留透明，避免邻格边缘露出。拖动从图标开始，点文字也能选，图集缺失时保留序号和完整文字。核对时要试一次错选、撤回、重排、寄出和重开。

[周测纪念章](../src/weekly/Pins.tsx) `#exam/weekly` 有 14 个独立的[珐琅模型](../models/weekpins)，从第一周的早餐到最后一周的鲤鱼旗。凸起的金属边、彩釉和凹槽阴影来自模型。390 像素宽的手机每行三枚，小于 360 像素改为两枚。收过的章带文字和对勾，离线缺图仍可读标题和状态。成绩单和已获章的周测封面都能翻到背面。提示、日文、语法和收藏按钮均可单独操作。

[旅途收藏](../src/story/Keepsakes.tsx) `#keepsakes` 分开记录收信与走访。寄出正确回信可收下本章的纪念物，完成本章全部委托后再盖到访章。17 枚章集齐才出现手帐封底。照片、信件和到访章都对应旅程经历。课程记录和 N1 整卷成绩见[学习规则](learning.md)。

## 动作与静帧

[Flipbook](../src/ui/Flipbook.tsx) 按每秒 15 帧依次显示完整的 3D 渲染帧，播一次后停在末帧。系统偏好减少动态效果时，组件只请求静帧。主动下载离线包时仍会保存对应资源。

| 使用场景 | 可编辑动作 | 图集 | 静帧 |
| --- | --- | --- | --- |
| 回信盖章 | [小晴落爪](../models/stamp/haru.blend) | [20 帧，5 × 4](../public/mementos/stamp-haru.webp) | [落印](../public/mementos/stamp-rest.webp) |
| 车站小邮局 | [邮车发车](../models/postoffice/carriage.blend) | [16 帧，4 × 4](../public/mementos/office-departure.webp) | [车厢](../public/mementos/office-carriage.webp) |
| 沿途小报 | [印刷机出纸](../models/printing/press.blend) | [16 帧，4 × 4](../public/mementos/press-sheet.webp) | [报纸出机](../public/mementos/press-rest.webp) |

[活字房](../src/typecase/Typecase.tsx) `#typecase/1` 使用[房间](../public/mementos/type-room.webp)和[空白木活字](../public/mementos/type-block.webp)两张静态模型渲染。每盘四字使用本地日文字体逐枚排入，也可以直接搜索。[常用汉字和读音练习](typecase.md)单独维护。

## 铁路地图

[铁路地图](../src/pages/Map.tsx) `#map` 延续五个学习阶段的线路。原有 11 份工程使用 Blender 5.2.6 LTS 和 Cycles 渲染，保留[原工程检查](evidence/railway/blender.json)和[历史重建对照](evidence/railway/geometry.json)。方形版本为窄屏单独排布地标和轨道。站点、缩放和进度标记与[线路数据](../src/data/railway.json)共用坐标。

| 地区 | 手机方形构图 | 横向原稿 | 场景细节 |
| --- | --- | --- | --- |
| 九州 | [方版](../public/art/kyushu-square.webp) | [海港](../public/art/kyushu.webp) | 海上鸟居、渡船、樱花和城楼 |
| 关西 | [方版](../public/art/kansai-square.webp) | [河街](../public/art/kansai.webp) | 五重塔、枫叶、过河朱桥和町屋 |
| 中部 | [方版](../public/art/chubu-square.webp) | [雪村](../public/art/chubu.webp) | 合掌屋、雪人和灯火 |
| 关东 | [方版](../public/art/kanto-square.webp) | [海岬](../public/art/kanto.webp) | 绣球花、海边电车和灯塔 |
| 东京 | [方版](../public/art/tokyo-square.webp) | [河湾](../public/art/tokyo.webp) | 铁塔、街道、路灯与高架列车 |
| 小晴 | [透明渲染](../public/art/haru.webp) | [角色工程](../models/scenes/haru.blend) | 深蓝站帽、白脸颊、红领巾和卷尾 |

## 手机验收

在 320 × 568 与 390 × 844 的触屏视口检查手帐、回信、相册和两张地图。小屏重点看标题断行、底栏与主按钮的间距、回信篮是否挡住选项、日语长句与注音能否完整展开。触摸拖出投递区时不能误选，减少动态效果后仍能确认结果。运行方法见[移动端回归](reproduction.md)，脚本见[回信](../tests/core/reply-board.spec.ts)、[相册](../tests/core/photos.spec.ts)和[截图检查](../scripts/screens.mjs)。

版面与文字审阅参考 Damir Sokolovsky 的 [unslop](https://github.com/heydamir/unslop)，保留 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名。
