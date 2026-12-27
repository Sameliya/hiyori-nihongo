// The launcher passes the version of the files it is serving. Previous workers
// did not intercept this path. Never fetch old map tiles during the handoff.
let target = new URL(location.href).searchParams.get('v')
const enter = () => location.replace('./' + location.hash)
const panel = document.querySelector('main')
const button = document.querySelector('button')
const tick = () => new Promise((resolve) => setTimeout(resolve, 120))
async function current(registration) {
  const worker = navigator.serviceWorker.controller
  if (
    !worker ||
    registration.installing ||
    registration.waiting ||
    registration.active?.state !== 'activated' ||
    worker.state !== 'activated'
  )
    return false
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const finish = (result) => {
      clearTimeout(timeout)
      channel.port1.close()
      resolve(result)
    }
    const timeout = setTimeout(() => finish(false), 500)
    channel.port1.onmessage = (ev) => finish(ev.data === target)
    worker.postMessage('hiyori-version', [channel.port2])
  })
}

async function prepare() {
  if (
    !target ||
    !/^hiyori-[0-9a-f]{16}$/.test(target) ||
    !('serviceWorker' in navigator) ||
    !('caches' in window)
  )
    return
  const registration = await navigator.serviceWorker
    .getRegistration(new URL('./', location.href))
    .catch(() => null)
  if (!registration?.active || (await current(registration))) return
  // A bookmark may point at the launch URL from an earlier installation.
  // HEAD is never answered from the previous worker's GET-only cache.
  const response = await fetch('./', { method: 'HEAD', cache: 'no-store' }).catch(() => null)
  if (!response) return
  const served = response.headers
    .get('X-Hiyori-Entry')
    ?.match(/^\/open\.html\?v=(hiyori-[0-9a-f]{16})$/)?.[1]
  if (served) target = served
  if (await current(registration)) return
  panel.hidden = false
  if (!registration.installing && !registration.waiting) await registration.update()
  const until = performance.now() + 45000
  while (!(await current(registration))) {
    if (performance.now() >= until) throw Error('Offline update timeout')
    await tick()
  }
}
const timer = setTimeout(() => {
  button.hidden = false
  panel.hidden = false
  panel.querySelector('p').textContent = '更新还没完成。请保持启动窗口打开，也可以重新检查。'
}, 12000)
button.addEventListener('click', () => location.reload())
prepare()
  .then(() => {
    clearTimeout(timer)
    enter()
  })
  .catch(() => {
    clearTimeout(timer)
    panel.hidden = false
    panel.querySelector('h1').textContent = '离线课程还没有更新'
    panel.querySelector('p').textContent = '学习进度还在。确认新版启动窗口已打开，再试一次。'
    button.hidden = false
  })
