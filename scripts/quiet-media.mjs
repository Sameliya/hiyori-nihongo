// Silent by default, test-only. Run before navigation, including in fresh and restored
// contexts. Load real files for metadata, but never invoke the platform
// player. A simulated end is a UI event, not an audio or listening test.
// Only an explicit opt-in can use the native media APIs.
export const quiet = process.env.HIYORI_QUIET !== '0'
export async function quietMedia(context, { silentMixer = false, syntheticPitch = false } = {}) {
  if (!quiet) return
  await context.addInitScript(
    ({ simulateMix, pitch }) => {
      if (window.__hiyoriTestMedia) return
      Object.defineProperty(window, '__hiyoriTestMedia', { value: 'simulated' })
      const proto = HTMLMediaElement.prototype
      const sessions = new WeakMap()
      const halt = function () {
        const old = sessions.get(this)
        if (!old) return
        sessions.delete(this)
        clearTimeout(old.end)
        old.cancel?.()
      }
      Object.defineProperties(proto, {
        autoplay: { get: () => false, set: () => {} },
        paused: {
          get() {
            return !sessions.has(this)
          },
        },
        pause: { value: halt },
        play: {
          // Some tests observe the simulated events by wrapping this method.
          writable: true,
          value: async function () {
            halt.call(this)
            const item = {}
            sessions.set(this, item)
            this.muted = true
            this.preload = 'auto'
            if (this.readyState < 1) {
              await new Promise((resolve, reject) => {
                const remove = () => {
                  this.removeEventListener('loadedmetadata', ready)
                  this.removeEventListener('error', fail)
                  item.cancel = undefined
                }
                const ready = () => {
                  remove()
                  resolve()
                }
                const fail = () => {
                  remove()
                  sessions.delete(this)
                  reject(Error('Cannot read audio metadata'))
                }
                item.cancel = ready
                this.addEventListener('loadedmetadata', ready)
                this.addEventListener('error', fail)
              })
            }
            if (sessions.get(this) !== item) return
            this.dispatchEvent(new Event('play'))
            this.dispatchEvent(new Event('playing'))
            // Timed exams must never get fake HTMLMediaElement.played ranges.
            if (this.loop || this.duration > 600) return
            item.end = window.setTimeout(
              () => {
                if (sessions.get(this) !== item) return
                sessions.delete(this)
                this.dispatchEvent(new Event('ended'))
              },
              Math.min(1500, Math.max(380, (this.duration * 1000) / (this.playbackRate || 1))),
            )
          },
        },
      })
      // A test of the optional on-state can use an inert command log. No actual
      // Web Audio context, decoder, output device or vibration API is reachable.
      const commands = []
      class InertMixer {
        state = 'running'
        currentTime = 0
        destination = null
        constructor() {
          commands.push('open')
        }
        async resume() {
          this.state = 'running'
        }
        async suspend() {
          this.state = 'suspended'
        }
        async close() {
          this.state = 'closed'
          commands.push('close')
        }
        async decodeAudioData(bytes) {
          return { duration: 48, bytes: bytes.byteLength }
        }
        createGain() {
          const ignore = () => {}
          return {
            context: this,
            connect: ignore,
            disconnect: ignore,
            gain: {
              value: 0,
              setTargetAtTime: ignore,
              linearRampToValueAtTime: ignore,
              cancelScheduledValues: ignore,
              setValueAtTime: ignore,
            },
          }
        }
        createBufferSource() {
          return {
            connect(node) {
              return node
            },
            disconnect() {},
            start() {
              commands.push('start:' + this.buffer.bytes)
            },
            stop() {
              commands.push('stop:' + this.buffer.bytes)
              this.onended?.()
            },
          }
        }
      }
      // Pitch tests connect a generated signal to a MediaStream, never to speakers.
      // The sink must be the browser's silent sink. Do not fall back to a device.
      const SilentAnalyzer =
        pitch && window.AudioContext
          ? class extends window.AudioContext {
              constructor() {
                super({ sinkId: { type: 'none' } })
                if (this.sinkId?.type !== 'none') {
                  void this.close()
                  throw Error('No output-free audio context available')
                }
              }
            }
          : undefined
      for (const key of ['speechSynthesis', 'AudioContext', 'webkitAudioContext']) {
        Object.defineProperty(window, key, {
          value: key === 'AudioContext' ? (simulateMix ? InertMixer : SilentAnalyzer) : undefined,
          configurable: false,
          writable: false,
        })
      }
      if (simulateMix) Object.defineProperty(window, '__hiyoriMixLog', { value: commands })
      if ('vibrate' in navigator)
        Object.defineProperty(navigator, 'vibrate', { value: () => false, configurable: false })
      if (navigator.mediaDevices)
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
          configurable: pitch,
          value: async () => {
            throw new Error('Device access is disabled in quiet UI tests')
          },
        })
    },
    { simulateMix: silentMixer === true, pitch: syntheticPitch === true },
  )
}
