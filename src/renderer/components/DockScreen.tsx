import { useEffect, useRef, useState } from 'react'
import { CAMERA_IDS, type ScreenChange, type ScreenStatus } from '../../shared/screenShow'

type Request = (change?: ScreenChange) => Promise<ScreenStatus | null>

/** What the audience sees, the one button that flips it, and the one camera on the screen and in the recording. */
export function DockScreen({ request }: { request: Request }) {
  const [status, setStatus] = useState<ScreenStatus | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const revision = useRef(0)

  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh(): Promise<void> {
      const at = revision.current
      try {
        const next = await request()
        if (mounted && at === revision.current) { setStatus(next); setError('') }
      } catch (failure) {
        if (mounted && at === revision.current) setError((failure as Error).message)
      }
      if (mounted) timer = setTimeout(() => void refresh(), 700)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [request])

  async function change(next: ScreenChange): Promise<void> {
    revision.current++
    setBusy(true)
    try {
      setStatus(await request(next))
      setError('')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      revision.current++
      setBusy(false)
    }
  }

  // No SCREEN scene in this collection (every other show): take no room at all.
  if (!status) return null

  const live = status.showing === 'camera'

  return (
    <section className="dock-section dock-screen" aria-label="Stage screen" data-showing={status.showing}>
      <p className="dock-screen-state" role="status">
        <span>Audience sees</span>
        <strong>{live ? (status.recordCamera ? `CAMERA ${status.recordCamera}` : status.program) : 'ANIMATION'}</strong>
      </p>
      <button type="button" className="dock-key dock-screen-flip" disabled={busy} onClick={() => void change({ flip: true })}>
        {live ? 'Show animation' : 'Show live camera'}
      </button>
      <div className="dock-screen-cameras" role="group" aria-label="Camera on the screen and in the recording">
        <span>Camera</span>
        {CAMERA_IDS.filter((id) => status.cameras.includes(id)).map((id) => (
          <button key={id} type="button" className="dock-key" aria-pressed={status.recordCamera === id} disabled={busy}
            aria-label={`Camera ${id} on the screen and in the recording`} onClick={() => void change({ camera: id })}>{id}</button>
        ))}
      </div>
      {!status.recordCamera && <p className="dock-screen-warning" role="alert">
        Recording is on “{status.program}”, not a camera. Press a Camera number.
      </p>}
      {!status.projectorOpen && <div className="dock-screen-open">
        <p role="alert">The stage screen is not open. Open it on:</p>
        {status.monitors.map((monitor) => (
          <button key={monitor.index} type="button" className="dock-key" disabled={busy}
            onClick={() => void change({ projectorMonitor: monitor.index })}>
            {monitor.name.replace(/\(\d+\)$/, '')} · {monitor.width}×{monitor.height}
          </button>
        ))}
      </div>}
      {error && <p className="dock-screen-warning" role="alert">{error}</p>}
    </section>
  )
}
