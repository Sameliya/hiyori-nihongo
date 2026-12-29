import { Picture } from './Loading'

// Each frame is a complete 3D render. Move the clipping window in discrete steps,
// and avoid even downloading the film for people who prefer reduced motion.
export function Flipbook({
  play,
  sheet,
  still,
  cols,
  rows,
  alt,
  className,
  fps = 15,
}: {
  play: boolean
  sheet: string
  still: string
  cols: number
  rows: number
  alt: string
  className: string
  fps?: number
}) {
  const active = play && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const n = cols * rows
  const crop = (i: number) =>
    'translate(' + (-100 * (i % cols)) / cols + '%,' + (-100 * Math.floor(i / cols)) / rows + '%)'
  function start(image: HTMLImageElement) {
    if (!active || typeof image.animate !== 'function') return
    const cells = Array.from({ length: n + 1 }, (_, i) => ({
      transform: crop(Math.min(n - 1, i)),
      easing: 'steps(1,end)',
    }))
    image.animate(cells, { duration: (1000 * n) / fps, iterations: 1, fill: 'forwards' })
  }
  return (
    <span className={className}>
      <Picture
        image={active ? sheet : still}
        className={active ? 'paw-film' : ''}
        alt={alt}
        style={
          active
            ? {
                width: cols * 100 + '%',
                height: rows * 100 + '%',
                transform: crop(n - 1),
                maxWidth: 'none',
                maxHeight: 'none',
              }
            : undefined
        }
        onLoad={(e) => start(e.currentTarget)}
      />
    </span>
  )
}
