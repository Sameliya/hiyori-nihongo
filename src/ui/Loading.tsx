import { Component, Suspense, type ReactNode, useEffect, useState, type ImgHTMLAttributes } from 'react'
import { catalog, resource, retryFailed } from '../lib/resources'
type Props = { children: ReactNode; label?: string; route?: string }
class FailedLoad extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  componentDidUpdate(previous: Props) {
    if (this.state.failed && this.props.route !== previous.route) {
      retryFailed()
      this.setState({ failed: false })
    }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    const office = this.props.route?.startsWith('office')
    const adventure = this.props.route?.startsWith('adventure/') || this.props.route?.startsWith('recall')
    return (
      <section className="paper pad stack load-failure" role="alert">
        <b>这部分内容暂时打不开</b>
        <p>若已离线，请先用下载过的课程。联网后可重新打开，学习进度会保留。</p>
        <div className="row wrap">
          <button
            className="btn primary"
            onClick={() => {
              retryFailed()
              this.setState({ failed: false })
            }}
          >
            重新加载
          </button>
          <button
            className="btn secondary"
            onClick={() => {
              retryFailed()
              location.hash = office ? 'journal' : adventure ? 'adventure' : 'map'
            }}
          >
            {office ? '回到手帐' : adventure ? '返回全部委托' : '回到地图'}
          </button>
        </div>
      </section>
    )
  }
}
export function Loading({ children, label = '正在打开…', route }: Props) {
  return (
    <FailedLoad route={route}>
      <Suspense
        fallback={
          <div className="opening" role="status">
            {label}
          </div>
        }
      >
        {children}
      </Suspense>
    </FailedLoad>
  )
}
// The first visit can precede worker activation. Fetching through resource()
// also persists the map that was actually shown on that visit.
export function Picture({
  image,
  ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { image: string }) {
  const path = catalog.art[image]
  const [source, set] = useState<{ path: string; url: string }>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    let live = true,
      url = ''
    fail(false)
    void resource(path)
      .then((r) => r.blob())
      .then((blob) => {
        if (!live) return
        url = URL.createObjectURL(blob)
        set({ path, url })
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [path])
  if (failed)
    return (
      <span className="art-unavailable" role="img" aria-label={props.alt}>
        ◇
      </span>
    )
  return <img {...props} src={source?.path === path ? source.url : undefined} />
}
