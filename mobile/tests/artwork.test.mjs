import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { installArtwork, stockArtwork } from '../scripts/artwork.mjs'
import { root } from '../scripts/config.mjs'

function fixture(t, platform) {
  const tmp = mkdtempSync(join(root, 'tests/artwork-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const folder = join(tmp, platform)
  const originals = stockArtwork(platform)
  for (const [name, bytes] of originals) {
    const path = join(folder, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes)
  }
  const read = (name) => readFileSync(join(folder, name))
  const apply = () => installArtwork(platform, folder)
  return { folder, originals, read, apply }
}

const size = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
function checkBitmaps({ originals, read }) {
  for (const [name, stock] of originals) {
    const current = read(name)
    assert.ok(!current.equals(stock), name)
    if (!name.endsWith('.png')) continue
    assert.deepEqual(size(current), size(stock), name)
    assert.equal(current[24], 8)
    assert.equal(current[25], name.endsWith('_round.png') ? 6 : 2)
    assert.equal(current.includes(Buffer.from('tIME')), false)
  }
}
function pixel(image, x, y) {
  return [
    ...execFileSync(
      'magick',
      ['png:-', '-crop', '1x1+' + x + '+' + y, '+repage', '-depth', '8', 'rgba:-'],
      { input: image },
    ),
  ]
}
const paper = [255, 250, 241, 255]

test('iOS 直接保留 Blender 原图，三个启动资源规格不变，重复处理不改文件', (t) => {
  const app = fixture(t, 'ios')
  assert.deepEqual(app.apply(), { updated: 4, preserved: [] })
  checkBitmaps(app)
  const paths = [...app.originals.keys()]
  const master = readFileSync(join(root, 'art/haru-1024.png'))
  assert.deepEqual(size(master), [1024, 1024])
  assert.ok(app.read(paths[0]).equals(master))
  const splash = app.read(paths[1])
  assert.ok(paths.slice(1).every((name) => app.read(name).equals(splash)))
  assert.deepEqual(pixel(splash, 0, 0), paper)
  assert.deepEqual(pixel(splash, 1110, 1110), paper)
  assert.notDeepEqual(pixel(splash, 1366, 1366), paper)
  assert.deepEqual(app.apply(), { updated: 0, preserved: [] })
})

test('Android 五档图标和所有启动图替换模板。圆形透明边、前景留边和启动主题一致', (t) => {
  const app = fixture(t, 'android')
  assert.deepEqual(app.apply(), { updated: 30, preserved: [] })
  checkBitmaps(app)
  const read = (path) => app.read('app/src/main/res/' + path)
  const round = read('mipmap-mdpi/ic_launcher_round.png')
  assert.equal(pixel(round, 0, 0)[3], 0)
  assert.equal(pixel(round, 24, 24)[3], 255)
  const fg = read('mipmap-mdpi/ic_launcher_foreground.png')
  assert.deepEqual(pixel(fg, 0, 0), [255, 204, 72, 255])
  assert.deepEqual(pixel(fg, 0, 107), [34, 105, 138, 255])
  for (const path of ['drawable-port-mdpi/splash.png', 'drawable-land-mdpi/splash.png']) {
    const image = read(path)
    const [w, h] = size(image)
    assert.deepEqual(pixel(image, 0, 0), paper)
    assert.notDeepEqual(pixel(image, w / 2, h / 2), paper)
  }
  assert.match(
    read('values/styles.xml').toString(),
    /windowSplashScreenAnimatedIcon">@mipmap\/ic_launcher/,
  )
  assert.match(read('values/styles.xml').toString(), /android:background">@drawable\/splash/)
  assert.match(read('values/styles.xml').toString(), /#fffaf1/)
  assert.match(
    read('drawable-v24/ic_launcher_foreground.xml').toString(),
    /@mipmap\/ic_launcher_foreground/,
  )
  assert.match(read('drawable/ic_launcher_background.xml').toString(), /@color\/ic_launcher_background/)
  assert.deepEqual(app.apply(), { updated: 0, preserved: [] })
})

test('初次定制、再次手改、删除与符号链接都不会被同步覆盖', (t) => {
  const app = fixture(t, 'ios')
  const [custom, edited, removed, link] = [...app.originals.keys()]
  const customPath = join(app.folder, custom)
  writeFileSync(customPath, 'existing custom art')
  unlinkSync(join(app.folder, removed))
  unlinkSync(join(app.folder, link))
  symlinkSync(customPath, join(app.folder, link))
  assert.deepEqual(app.apply(), { updated: 1, preserved: [custom, removed, link] })
  writeFileSync(join(app.folder, edited), 'changed since sync')
  assert.deepEqual(app.apply(), { updated: 0, preserved: [custom, edited, removed, link] })
  assert.equal(app.read(custom).toString(), 'existing custom art')
  assert.equal(app.read(edited).toString(), 'changed since sync')
  assert.throws(() => app.read(removed), /ENOENT/)
  assert.equal(app.read(link).toString(), 'existing custom art')
  const linkedProject = join(dirname(app.folder), 'linked-project')
  symlinkSync(app.folder, linkedProject, 'dir')
  assert.throws(() => installArtwork('ios', linkedProject), /符号链接/)
})
