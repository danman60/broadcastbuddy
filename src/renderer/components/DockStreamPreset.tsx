import { useEffect, useRef, useState } from 'react'
import { STREAM_PRESETS, type StreamPreset, type StreamPresetStatus } from '../../shared/obsPlugin'

export function DockStreamPreset({ active, outputActive, request }: {
  active: boolean
  outputActive: boolean
  request: (mode?: StreamPreset, profileRevision?: number) => Promise<StreamPresetStatus>
}) {
  const [status, setStatus] = useState<StreamPresetStatus>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const write = useRef(false)
  const revision = useRef(0)
  useEffect(() => {
    if (!active) return
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!write.current) {
        const requestedAt = revision.current
        try {
          const result = await request()
          if (mounted && revision.current === requestedAt) { setStatus(result); setError('') }
        } catch (failure) {
          if (mounted && revision.current === requestedAt) {
            setStatus(undefined)
            setError((failure as Error).message)
          }
        }
      }
      if (mounted) timer = setTimeout(() => void refresh(), 5_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [active, outputActive, request])

  async function apply(mode: StreamPreset) {
    if (write.current || !status) return
    write.current = true
    revision.current++
    setSaving(true)
    setError('')
    try { setStatus(await request(mode, status.profileRevision)) }
    catch (failure) { setError((failure as Error).message) }
    finally { write.current = false; setSaving(false) }
  }

  const locked = outputActive || status?.locked === true
  return <section className="dock-stream-preset" aria-label="Stream output mode">
    <div className="dock-row">
      <h2>Stream output</h2>
      {status && <span>{status.resolution.replace('x', '×')} · {status.bitrate.toLocaleString()} kbps</span>}
    </div>
    <div className="dock-stream-preset-options">
      {STREAM_PRESETS.map(({ id, label, resolution, bitrate }) => <button type="button" className="dock-key" key={id}
        disabled={!status || locked || saving} aria-pressed={status?.mode === id} onClick={() => void apply(id)}>
        <strong>{label}</strong><span>{resolution} · {bitrate.toLocaleString()} kbps</span>
      </button>)}
    </div>
    {locked && <p className="dock-event-caption">Available when OBS outputs are idle.</p>}
    {error && <p className="dock-notice" role="status">{error}</p>}
  </section>
}
