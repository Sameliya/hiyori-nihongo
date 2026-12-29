# 《沿途来信》建模与交付

仓库保留 **177 份可编辑的 Blender 工程**。手机端通过 [构建脚本](../scripts/parts.mjs) 读取 180 张 WebP 和 4 个 PNG 图标。模型、灯光和材质留在创作端。画面对应的手势、题目与故事见[美术与交互](../docs/art-direction.md)。

## 找到要改的工程

| 工程目录 | 份数 | 建模入口 | 正式输出，尺寸单位为像素 |
| --- | ---: | --- | --- |
| [letters](letters) | 21 | [letters.py](letters.py) | [postcards](../public/postcards) 下的 `letter-*.webp`。17 处地方场景、玄关和屋台各 960 × 624，海边列车 960 × 446，透明小晴 480 × 480 |
| [waypoints](waypoints) | 81 | [waypoints.py](waypoints.py) 和 `stops_*.py` | [postcards](../public/postcards) 下的 `station-NNN.webp`，880 × 572 |
| [mementos](mementos) | 17 | [mementos.py](mementos.py) | 每章一件 `token-章节名.webp`，384 × 384 |
| [weekpins](weekpins) | 14 | [weekpins.py](weekpins.py) | `week-07.webp` 至 `week-98.webp`，384 × 384 的透明珐琅章 |
| [pieces](pieces) | 17 | [pieces.py](pieces.py) 和 `pieces_*.py` | 每章一张 `piece-章节名.webp`，768 × 512，合计 67 件回信道具 |
| [cast](cast) | 4 | [cast.py](cast.py) | 四张 1600 × 320 透明图集，每人五种表情。林、田中、千代、小晴各有独立工程 |
| [counter](counter) | 1 | [counter.py](counter.py) | 6 × 4 的物件图集和 960 × 600 的庭院。庭院里的四个落点和手电筒判定一致 |
| [handoff](handoff) | 2 | [handoff.py](handoff.py) | 720 × 240 的两处车座。厨房图集是 3 × 2 的六种摆盘，每格 600 × 196 |
| [postmap](postmap) | 1 | [postmap.py](postmap.py) | `postmap-japan.webp`，840 × 960，另存 [17 个地标的投影坐标](../src/data/postmap.json) |
| [stamp](stamp) | 1 | [stamp.py](stamp.py) | `stamp-haru.webp` 1600 × 1280，`stamp-rest.webp` 320 × 320 |
| [postoffice](postoffice) | 3 | [postoffice.py](postoffice.py) | `office-counter.webp`、`office-carriage.webp` 各 960 × 480，`office-parcel.webp` 384 × 384，`office-departure.webp` 1920 × 960 |
| [printing](printing) | 1 | [printing.py](printing.py) | `press-sheet.webp` 2240 × 1120，`press-rest.webp` 560 × 280 |
| [typecase](typecase) | 2 | [typecase.py](typecase.py) | `type-room.webp` 900 × 360，`type-block.webp` 256 × 256 |
| [icon](icon) | 1 | [icon.py](icon.py) | [icons](../public/icons) 下 192、512、可裁切 512 和 Apple 180 四张不透明正方形 PNG |
| [scenes](scenes) | 11 | [build.py](build.py) | [art](../public/art) 下五地铁路图各有 2160 × 1200 和 1440 × 1440 两版，`haru.webp` 768 × 768 |

表中从纪念物到活字房的 WebP 都在 [public/mementos](../public/mementos)。[pageArt](../src/story/chapters.ts) 选择每站照片。第 2、7 站用玄关和屋台，第 91 站用小剧场，其余 16 个章节场景用于各章首站。要找第 43 站，打开 [hida.blend](letters/hida.blend)。第 44 站则是 [station-044.blend](waypoints/station-044.blend)。

## 先看原稿

用 Blender 5.2 LTS 打开 [rain.blend](letters/rain.blend)，按数字键盘 0 切换相机视角。在大纲视图选中 `Folded umbrella` 开头的父物体可移动一整把伞。需要手改时，先「另存为」到自己的目录。F12 只预览当前帧，要保存画面可用「图像 → 另存为」。从脚本重建会重新生成几何，手工改动要另行同步。

下列命令从仓库根目录运行。新版手帐工程在 macOS Blender 5.2.3 LTS 核对，命令使用 Blender 自带 Python。若命令行找不到 Blender，可把 `blender` 换成 `/Applications/Blender.app/Contents/MacOS/Blender`。

## 在副本检查

用副本可以连同旧版铁路检查一起运行，保留原稿、正式图片和历史报告。下列命令创建临时目录并复制源文件，随后在同一个终端里调用 `hiyori_blender`。请保留目录结构，勿用符号链接代替副本。脚本按自身位置推算项目根目录，仅切换当前目录不能改变输出位置。

```sh
work="$(mktemp -d)" &&
  mkdir -p "$work/public" "$work/src" "$work/content" "$work/docs/evidence" &&
  cp -R models "$work/" &&
  cp -R public/art public/postcards public/mementos public/icons "$work/public/" &&
  cp -R src/data src/story "$work/src/" &&
  cp -R content/weekly "$work/content/" &&
  cp -R docs/evidence/railway "$work/docs/evidence/" &&
  printf '副本目录 %s\n' "$work"

hiyori_blender() (
  cd "${work:?}" || exit 1
  HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 "$@"
)
```

以下检查无需出图。前两项分别核对 21 个章节及附属工程、81 个站点工程。地图和图标必须带上 `-- --check`，否则会执行重建。

```sh
hiyori_blender -P models/verify_letters.py
hiyori_blender -P models/verify_letters.py -- --waypoints
hiyori_blender -P models/verify_mementos.py
hiyori_blender -P models/verify_weekpins.py
hiyori_blender -P models/verify_pieces.py
hiyori_blender -P models/cast_verify.py
hiyori_blender -P models/counter_verify.py
hiyori_blender -P models/handoff_verify.py
hiyori_blender -P models/stamp_verify.py
hiyori_blender -P models/postoffice_verify.py
hiyori_blender -P models/printing_verify.py
hiyori_blender -P models/typecase_verify.py
hiyori_blender -P models/postmap.py -- --check
hiyori_blender -P models/icon.py -- --check
```

[检查记录](../docs/evidence/railway)中 `letters`、`waypoints`、`mementos`、`stamp` 和 `postoffice` 各有一份 JSON。对应脚本默认核对现有记录。仅在确认修改正确后，才给对应命令加 `-- --record` 更新副本中的记录。站点使用 `-- --waypoints --record`。先核对源文件、图像和记录的差异，再一起更新。读档检查和文件散列不能替代画面对照。

若要重新渲染并逐字节比较，`verify_weekpins.py`、`verify_pieces.py`、`printing_verify.py`、`typecase_verify.py` 支持追加 `-- --rerender`。它们在临时目录出图。跨平台或 Blender 版本变化时要保留差异，先核实构图、网格和渲染设置。

## 选择性重建

下面的命令仍使用上面的副本。只看手改的工程可执行第一行，直接读取保存的场景。其余命令从 Python 脚本建模，并把结果写到副本的 `preview/`。

```sh
hiyori_blender models/letters/rain.blend -F PNG -o "$work/preview/rain-####" -f 1
hiyori_blender -P models/letters.py -- --preview --output preview/letters rain
hiyori_blender -P models/waypoints.py -- --preview --output preview/stations 44 100
hiyori_blender -P models/mementos.py -- --output preview/tokens hida
hiyori_blender -P models/weekpins.py -- --output preview/pins 07 98
hiyori_blender -P models/pieces.py -- --preview --output preview/pieces hida
hiyori_blender -P models/build.py -- --preview --output preview/railway kyushu kyushu-square
```

- `--` 分隔 Blender 和脚本参数。章节名取对应文件名去掉扩展名。站点传十进制站号，跳过上文的 19 个已有场景。不传名称或站号时会处理全组。
- `letters.py`、`waypoints.py`、`mementos.py`、`pieces.py` 不带 `--output` 时更新各自正式图片。加 `--save` 会覆盖相应 `models/` 下的工程，即使另给了图片输出目录。纪念物没有 `--preview`。预览其他三组时用单独的 `--output`，省略 `--save`。
- `weekpins.py` 以一周最后一课的课号选章。`--save` 会覆盖对应工程，`--output` 只指定图片目录。[校验脚本](verify_weekpins.py)同时核对周测标题、网格闭合、材质、透明边距和尺寸。14 枚章共 140,925 个顶点，WebP 合计 390,522 字节。
- `postoffice.py -- counter parcel` 只重建柜台和包裹。`postoffice.py -- carriage` 另导出发车动画，加 `--still` 时跳过动画图集。它们都会写工程和静帧。改过车厢动作后应同时检查图集与静帧。
- `stamp.py`、`printing.py`、`typecase.py` 直接更新整组工程与成图，不接受独立输出路径。`icon.py` 和 `postmap.py` 省略 `-- --check` 也会直接写入。可在副本中执行 `hiyori_blender -P models/printing.py`，比较结果后再挑选要保留的文件。
- 铁路 `build.py` 支持 `--width`、`--samples` 和 `--models 目录`。后者单独指定工程保存位置。`--output` 同时决定 WebP 和单景 JSON 的目录。正式尺寸下省略 `--output` 会写入 `public/art` 和 `docs/evidence/railway`。

## 铁路工程的历史基准

铁路单独保留 [11 份工程核对记录](../docs/evidence/railway/blender.json) 和 [逐网格对照](../docs/evidence/railway/geometry.json)，基准环境为 Blender 5.2.6 LTS。原流程也可在独立的 64 位 Python 3.13 环境安装 [bpy 5.2.6](requirements.txt) 后运行。以下两条命令会在副本中依次写入 `blender.json` 和 `geometry.json`。

```sh
hiyori_blender -P models/verify.py
hiyori_blender -P models/rebuild_check.py
```

### 跨版本只读复核

在仓库根目录执行[几何对照](verify_rail_portable.py)。脚本只在内存中重建，向终端打印结果，无需渲染或更新历史报告。默认先运行两组等价样例和 12 个反例，再检查全部 11 份工程。只想检查比较器时，在命令末尾加 `-- --self-test`。

```sh
HIYORI_THREADS=2 blender -b -t 2 --factory-startup --disable-autoexec --python-exit-code 1 -P models/verify_rail_portable.py
```

逐网格核对名称、父物体、倒角、材质、边连接、三角形和多边形的顶点环。允许环起点变化，保留绕向和每面的材质、平滑设置。局部和世界坐标各分量允许的绝对误差为 `2e-6` 个场景单位，变换矩阵各分量为 `1e-7`。同一编号超出位置容差的点须在未匹配点中找到唯一对应。重复占用、缺点或有多个候选都会报错。

在 macOS Blender 5.2.3 LTS 副本上，`verify.py` 通过，11 份原工程的网格散列与历史值一致。`rebuild_check.py` 的重建结果未通过逐字节比较，11 份均有浮点坐标差异。只读几何对照通过了 4,335 个网格、1,631,184 个顶点，其中 56 处面馆（`Noodle shop`）共 896 个方木角点换序。重新对应后，局部和世界坐标的最大分量误差均为 `1.90734863e-6`，变换矩阵为 `5.96046448e-8`。该对照仅核实模型的几何和材质，历史基准与严格判定保持原样。

[kit.py](kit.py) 提供网格、相机与灯光。[districts.py](districts.py)、[siting.py](siting.py)、[rail.py](rail.py) 以 [railway.json](../src/data/railway.json) 安排站点和轨道。[land.py](land.py)、[town.py](town.py)、[city.py](city.py)、[detail.py](detail.py) 搭建沿线地物，[haru.py](haru.py) 构建站长小晴。
