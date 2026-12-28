# 铁路场景与站长小晴

[scenes](scenes) 里有 11 个可编辑的 Blender 工程。九州、关西、中部、关东、东京各有两种构图，文件名带 `-square` 的是窄屏版。`haru.blend` 是透明背景的站长小晴。各场景和渲染图的对应关系见[地区图册](../docs/art-direction.md)。

用 Blender 5.2 LTS 打开 [kyushu.blend](scenes/kyushu.blend)。数字键盘 0 切换正交相机和自由视角。选 Outliner 中的上层空物体可移动整件道具。按 F12 使用 Cycles CPU 渲染，再选择「图像 → 另存为」。场景含独立的网格、材质、灯光与相机，无需外部贴图。

网页直接读取 [public/art](../public/art) 里的 WebP。桌面版为 2160 × 1200，窄屏版为 1440 × 1440，角色为 768 × 768。站点按钮与进度由 [Map.tsx](../src/pages/Map.tsx) 绘制。

## 从脚本重建

以下命令在仓库根目录运行。使用 64 位 Python 3.13 和 [bpy 5.2.6](requirements.txt)。建模可以与课程工具分用两个虚拟环境。

```powershell
python -m venv .venv-model
$py = '.\.venv-model\Scripts\python.exe'
& $py -m pip install -r models/requirements.txt
& $py -B models/verify.py
& $py -B models/rebuild_check.py
```

第一项检查会在 Blender 中打开每个工程，核对文件散列、相机、光源、网格、材质和图片依赖。第二项用脚本重建网格，复核几何和材质分配。输出见[工程检查](../docs/evidence/railway/blender.json)和[重建对照](../docs/evidence/railway/geometry.json)。这两项检查都不需要重新出图。

先在独立目录预览九州的两种构图。第二条命令按正式尺寸生成全套工程和渲染图，CPU 渲染需要较长时间。

```powershell
& $py -B models/build.py --preview --output build-art/preview kyushu kyushu-square
& $py -B models/build.py --output build-art/pictures --models build-art/scenes
```

使用 `--output` 把图片和同名 JSON 写到指定目录，使用 `--models` 另存可编辑工程。正式渲染省略 `--output` 时会直接更新 `public/art` 和 `docs/evidence/railway`。保留自定义 Blender 改动时，请在不同目录重建。替换工程时要一起更新图片和对应 JSON，再执行两项检查。手动修改的网格需同步改动脚本才能通过重建对照。

| 源文件 | 负责内容 |
| --- | --- |
| [build.py](build.py)、[kit.py](kit.py) | 生成入口、基础网格、斜切边、曲线、材质、相机和灯光 |
| [land.py](land.py)、[town.py](town.py)、[city.py](city.py)、[detail.py](detail.py) | 地形、水岸、建筑与沿线小物件 |
| [siting.py](siting.py)、[rail.py](rail.py) | 轨道曲线与地标占地 |
| [districts.py](districts.py) | 五地横版和方版的场景布局 |
| [haru.py](haru.py) | 站长小晴的帽子、脸、领巾、四肢和卷尾 |
