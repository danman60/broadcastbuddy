import { useEffect, useId, useRef, useState } from 'react'

const adjustmentKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']

export function DockCameraAudio({ readPeak, requestVolume }: {
  readPeak: () => Promise<number | null>
  requestVolume: (value?: number) => Promise<number>
}) {
  const volumeId = useId()
  const [peak, setPeak] = useState<number | null>(null)
  const [volume, setVolume] = useState<number | null>(null)
  const [draft, setDraft] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<number | null>(null)
  const editing = useRef(false)
  const saving = useRef(false)
  const revision = useRef(0)

  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!document.hidden) {
        const latest = await readPeak().catch(() => null)
        if (mounted) setPeak(latest)
      }
      if (mounted) timer = setTimeout(() => void refresh(), 100)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [readPeak])

  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!document.hidden && !editing.current && !saving.current) {
        const started = revision.current
        const latest = await requestVolume().catch(() => null)
        if (mounted && started === revision.current && !editing.current) setVolume(latest)
      }
      if (mounted) timer = setTimeout(() => void refresh(), 4_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [requestVolume])

  function discard() {
    editing.current = false
    pending.current = null
    setDraft(null)
  }

  async function apply() {
    const next = pending.current
    editing.current = false
    pending.current = null
    if (next === null || saving.current) return
    if (next === volume) { setDraft(null); return }
    saving.current = true
    revision.current++
    setBusy(true)
    setError('')
    try {
      setVolume(await requestVolume(next))
    } catch {
      setError('Tail 2 did not confirm mic volume.')
      setVolume(await requestVolume().catch(() => null))
    } finally {
      saving.current = false
      setBusy(false)
      setDraft(null)
    }
  }

  const db = peak !== null && peak > 0 ? Math.round(20 * Math.log10(peak)) : -60
  const fill = Math.max(0, Math.min(100, (db + 60) / 60 * 100))
  const levelText = peak === null ? '—' : peak === 0 ? '−∞ dBFS' : `${db} dBFS`
  const displayedVolume = draft ?? volume
  return <section className="dock-audio" aria-label="Tail 2 audio">
    <span>Tail 2 mic</span>
    <div className="dock-audio-meter" role="meter" aria-label="Tail 2 mic input peak"
      aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.max(-60, Math.min(0, db))}
      aria-valuetext={peak === null ? 'Meter unavailable' : levelText} title={peak === null ? 'Meter unavailable' : undefined}>
      <span style={{ width: `${fill}%` }} data-level={db >= -3 ? 'peak' : db >= -12 ? 'high' : 'normal'} />
    </div>
    <span className="dock-audio-value" aria-hidden="true">{levelText}</span>
    <label htmlFor={volumeId}>Volume</label>
    <input id={volumeId} type="range" min={0} max={100} value={displayedVolume ?? 0}
      aria-label="Tail 2 mic volume" aria-valuetext={displayedVolume === null ? 'Unavailable' : `${displayedVolume}%`}
      disabled={volume === null} aria-disabled={busy} aria-busy={busy}
      onPointerDown={(event) => {
        if (event.button !== 0 || saving.current) return
        editing.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerUp={() => void apply()} onPointerCancel={discard} onBlur={() => void apply()}
      onKeyDown={(event) => { if (adjustmentKeys.includes(event.key)) editing.current = true }}
      onKeyUp={(event) => { if (adjustmentKeys.includes(event.key)) void apply() }}
      onChange={(event) => {
        if (saving.current) return
        pending.current = event.currentTarget.valueAsNumber
        setDraft(pending.current)
        if (!editing.current) void apply()
      }} />
    <span className="dock-audio-value">{displayedVolume === null ? '—' : `${displayedVolume}%`}</span>
    {error && <p className="dock-notice" role="alert">{error}</p>}
  </section>
}
