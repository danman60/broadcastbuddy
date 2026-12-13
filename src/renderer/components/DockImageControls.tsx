import { useEffect, useId, useState } from 'react'
import { COLOR_FIELDS, COLOR_STYLES, EXPOSURE_COMPENSATION, EXPOSURE_METERING, EXPOSURE_MODES, SHUTTER_SPEEDS,
  WHITE_BALANCE_MODES, type Tail2Image, type Tail2ImageChange } from '../../shared/tail2Image'

const labels: Record<string, string> = { auto: 'Auto', manual: 'Manual', global: 'Whole frame', face: 'Face priority',
  daylight: 'Daylight', fluorescent: 'Fluorescent', tungsten: 'Tungsten', cloudy: 'Cloudy',
  standard: 'Standard', outdoor: 'Outdoor', pastel: 'Pastel', brightness: 'Brightness', contrast: 'Contrast',
  saturation: 'Saturation', hue: 'Hue', sharpness: 'Sharpness' }

function Choice<T extends string | number>({ label, options, value, change, display }: {
  label: string; options: readonly T[]; value: T; change: (value: T) => void; display?: (value: T) => string
}) {
  return <label className="dock-image-field">{label}
    <select value={value} onChange={(event) => {
      const next = options.find((choice) => String(choice) === event.target.value)
      if (next !== undefined) change(next)
    }}>
      {options.map((option) => <option key={option} value={option}>{display?.(option) ?? labels[String(option)] ?? option}</option>)}
    </select>
  </label>
}

function ImageNumber({ label, value, min, max, change }: {
  label: string; value: number; min: number; max: number; change: (value: number) => void
}) {
  const inputId = useId()
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const next = Number(draft)
  const valid = draft.trim() !== '' && Number.isInteger(next) && next >= min && next <= max && next !== value
  function apply() {
    if (!valid) return
    setDraft(String(value))
    change(next)
  }
  return <div className="dock-image-field">
    <label htmlFor={inputId}>{label}</label>
    <div className="dock-image-number">
      <input id={inputId} type="number" min={min} max={max} value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') apply() }} />
      {draft !== String(value) && <button type="button" aria-label={`Set ${label}`} disabled={!valid} onClick={apply}>Set</button>}
    </div>
  </div>
}

export function DockImageControls({ request }: { request: (change?: Tail2ImageChange) => Promise<Tail2Image> }) {
  const [image, setImage] = useState<Tail2Image | null>(null)
  const [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    void request().then((result) => { if (active) setImage(result) }, (failure: Error) => {
      if (active) { setNotice(failure.message); setError(true) }
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [request])

  async function update(change?: Tail2ImageChange) {
    setBusy(true)
    setNotice('')
    setError(false)
    try {
      setImage(await request(change))
      if (change) setNotice('Applied on Tail 2.')
    } catch (failure) {
      setError(true)
      setNotice((failure as Error).message)
      setImage(await request().catch(() => null))
    } finally {
      setBusy(false)
    }
  }

  return <div className="dock-image-controls" aria-busy={busy}>
    {image && <>
      <fieldset disabled={busy}>
        <legend>Exposure</legend>
        <Choice label="Exposure mode" options={EXPOSURE_MODES} value={image.exposure.mode}
          change={(value) => void update({ kind: 'exposure', value })} />
        {image.exposure.mode === 'auto' ? <>
          <Choice label="Metering" options={EXPOSURE_METERING} value={image.exposure.metering}
            change={(value) => void update({ kind: 'metering', value })} />
          <Choice label="Compensation" options={EXPOSURE_COMPENSATION} value={image.exposure.ev}
            display={(value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} EV`} change={(value) => void update({ kind: 'ev', value })} />
        </> : <>
          <ImageNumber label="ISO" value={image.exposure.iso} min={100} max={6400}
            change={(value) => void update({ kind: 'iso', value })} />
          <Choice label="Shutter" options={Array.from(new Set([image.exposure.shutter, ...SHUTTER_SPEEDS])).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))} value={image.exposure.shutter}
            change={(value) => void update({ kind: 'shutter', value })} />
        </>}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Color</legend>
        <Choice label="White balance" options={WHITE_BALANCE_MODES} value={image.whiteBalance.mode}
          change={(value) => void update({ kind: 'whiteBalance', value })} />
        {image.whiteBalance.mode === 'manual' && <ImageNumber label="Temperature (K)" value={image.whiteBalance.temperature}
          min={2000} max={10000} change={(value) => void update({ kind: 'temperature', value })} />}
        <Choice label="Image style" options={COLOR_STYLES} value={image.color.mode}
          change={(value) => void update({ kind: 'style', value })} />
        {image.color.mode === 'manual' && COLOR_FIELDS.map((field) => (
          <ImageNumber key={field} label={labels[field]} value={image.color[field]} min={0} max={100}
            change={(value) => void update({ kind: 'color', field, value })} />
        ))}
      </fieldset>
    </>}
    <p className="dock-notice" role={error ? 'alert' : 'status'}>{busy ? image ? 'Updating Tail 2…' : 'Reading Tail 2…' : notice}</p>
    {!busy && error && <button type="button" className="dock-key" onClick={() => void update()}>Read camera again</button>}
  </div>
}
