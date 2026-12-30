import { useEffect, useRef, useState } from 'react'
import { CAMERA_IDS, type CameraId, type ScreenChange, type ScreenStatus } from '../../shared/screenShow'

type Request = (change?: ScreenChange) => Promise<ScreenStatus | null>

/** What the audience sees, the one button that flips it, and which camera the screen and the recording use. */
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
  const picker = (label: string, selected: CameraId | null, pick: (id: CameraId) => ScreenChange) => (
    <div className="dock-screen-cameras" role="group" aria-label={label + ' camera'}>
      <span>{label}</span>
      {CAMERA_IDS.filter((id) => status.cameras.includes(id)).map((id) => (
        <button key={id} type="button" className="dock-key" aria-pressed={selected === id} disabled={busy}
          aria-label={`${label} camera ${id}`} onClick={() => void change(pick(id))}>{id}</button>
      ))}
    </div>
  )

  return (
    <section className="dock-section dock-screen" aria-label="Stage screen" data-showing={status.showing}>
      <p className="dock-screen-state" role="status">
        <span>Audience sees</span>
        <strong>{live ? (status.screenCamera ? `CAMERA ${status.screenCamera}` : 'BLACK') : 'ANIMATION'}</strong>
      </p>
      <button type="button" className="dock-key dock-screen-flip" disabled={busy} onClick={() => void change({ flip: true })}>
        {live ? 'Show animation' : 'Show live camera'}
      </button>
      {picker('Screen', status.screenCamera, (id) => ({ screenCamera: id }))}
      {picker('Record', status.recordCamera, (id) => ({ recordCamera: id }))}
      {!status.recordCamera && <p className="dock-screen-warning" role="alert">
        Recording is on “{status.program}”, not a camera. Press a Record number.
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
