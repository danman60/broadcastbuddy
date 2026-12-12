import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import { TRACKING_ZOOM_CHOICES, type CameraBatteryStatus, type StationCaptureClient, type TrackingZoom } from '../shared/obsPlugin'
import type { FlipBook, StationCaptureStatus } from '../shared/stationCapture'
import { XBOX_MOTION_LIMITS, type XboxMotionSpeeds } from '../shared/xboxMotion'
import {
  FlipBookPlayer, photoCaptureLabel, StationCaptureSettingsFields, useStationCapture,
} from './components/StationCapturePanel'
import './styles/global.css'
import './styles/settings.css'
import './styles/obsPlugin.css'

const launchKey = location.hash.slice(1)
if (/^[a-f0-9]{64}$/.test(launchKey)) sessionStorage.setItem('broadcastbuddy-dock-key', launchKey)
const key = sessionStorage.getItem('broadcastbuddy-dock-key') ?? ''
history.replaceState(null, '', location.pathname)

async function control<T>(action: string, params: object = {}): Promise<T> {
  const response = await fetch(`/control/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(params),
    signal: action === 'status' || action === 'tracking-status' ? AbortSignal.timeout(10_000) : undefined,
  })
  if (response.status === 401) throw new Error('Reopen OBS to reconnect this dock.')
  const body = await response.json()
  if (!response.ok) throw new Error(body.error ?? 'The companion could not complete this action.')
  return body.result
}

const client: StationCaptureClient = {
  stationStatus: () => control('status'),
  stationConfigure: (config) => control('configure', { config }),
  stationChooseFolder: () => control('choose-folder'),
  stationOpenFolder: () => control('open-folder'),
  stationRetry: (id) => control('retry', { id }),
  stationSavePhoto: (id, frame) => control('save-photo', { id, frame }),
}

const presets = ['A', 'B', 'X', 'Y'] as const

const iconPaths = {
  gear: 'M10 2h4l.65 2.3 2.6 1.5 2.3-.55 2 3.5-1.6 1.75v3l1.6 1.75-2 3.5-2.3-.55-2.6 1.5L14 22h-4l-.65-2.3-2.6-1.5-2.3.55-2-3.5 1.6-1.75v-3L2.45 8.75l2-3.5 2.3.55 2.6-1.5Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  camera: 'M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm12 5 6-3.5v11L16 14',
  sliders: 'M4 7h8m4 0h4M4 17h4m4 0h8M14 4v6M10 14v6',
  home: 'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2z',
  track: 'M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3 M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z',
  stop: 'M7 4.5h10a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5Z',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  menu: 'M5 6h14M5 12h14M5 18h14',
  folder: 'M2 7V5q0-2 2-2h5l3 3h8q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7Zm0 3h20',
  film: 'M4.5 3h15A2.5 2.5 0 0 1 22 5.5v13A2.5 2.5 0 0 1 19.5 21h-15A2.5 2.5 0 0 1 2 18.5v-13A2.5 2.5 0 0 1 4.5 3Zm1.5 0v18M18 3v18M2 8h4m-4 4h4m-4 4h4m12-8h4m-4 4h4m-4 4h4M6 12h12',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
}

function Icon({ name }: { name: keyof typeof iconPaths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={iconPaths[name]} /></svg>
}

const feedLabels: Record<StationCaptureStatus['feed'], string> = {
  off: 'Feed off',
  connecting: 'Connecting',
  live: 'Connected',
  retrying: 'Reconnecting',
  'low-storage': 'Low disk space',
}

function CaptureSummary({ status, error }: { status: StationCaptureStatus | null; error: string }) {
  const capture = error ? undefined : status?.photoCapture
  const hint = error || status?.feedNotice ||
    (capture === 'saving' ? 'Build flipbooks after recording.' : '')
  const [battery, setBattery] = useState<CameraBatteryStatus | null>()
  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh(): Promise<void> {
      const result = await control<CameraBatteryStatus | null>('camera-battery').catch(() => null)
      if (!mounted) return
      setBattery(result)
      timer = setTimeout(() => void refresh(), 10_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [])
  const power = battery?.charging ? 'Charging' : battery?.externalPower === true ? 'Plugged in'
    : battery?.externalPower === false ? 'On battery' : undefined
  return (
    <div className="dock-status" data-capture={capture} data-feed={error ? undefined : status?.feed}
      data-error={Boolean(error)} role="status">
      <div className="dock-status-copy">
        <div className="dock-feed">OBSBOT Tail 2 <span>{error ? 'Status unavailable' : status ? feedLabels[status.feed] : 'Connecting'}</span></div>
        <strong>{capture ? photoCaptureLabel[capture] : error ? '4K capture status unavailable' : 'Reading capture status…'}</strong>
        {battery === null && <p>Battery unavailable</p>}
        {battery && <p>{[`Battery ${battery.percent}%`, power,
          battery.temperatureC === undefined ? undefined : `${battery.temperatureC}°C`].filter(Boolean).join(' · ')}</p>}
        {hint && <p>{hint}</p>}
      </div>
      <div className="dock-status-art" aria-hidden="true">
        <svg viewBox="0 0 112 124">
          <g transform="translate(7 26)">
            <g transform="translate(36 0) rotate(14 28 34)" opacity=".42">
              <rect width="56" height="68" rx="6" /><path d="M6 7h44v45H6z" />
            </g>
            <g transform="translate(20 3) rotate(1 28 34)" opacity=".8">
              <rect width="56" height="68" rx="6" /><path d="M6 7h44v45H6z" />
            </g>
            <g transform="translate(6 9) rotate(-11 28 34)">
              <rect className="dock-art-front" width="56" height="68" rx="6" />
              <rect x="5.5" y="5.5" width="45" height="47" rx="2.5" />
              <g transform="translate(28 29)">
                <circle r="14" />
                {[0, 60, 120, 180, 240, 300].map((angle) =>
                  <path key={angle} transform={'rotate(' + angle + ')'} d="M-3.5-6.06H12.62" />)}
              </g>
              <path d="M7 60h13" opacity=".8" /><circle cx="48" cy="60" r="1.3" fill="currentColor" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  )
}

function DockDialog({ id, title, dialog, children, onClose }: {
  id: string
  title: string
  dialog: RefObject<HTMLDialogElement>
  children: ReactNode
  onClose?: () => void
}) {
  return (
    <dialog id={id} ref={dialog} onClose={onClose} aria-labelledby={id + '-title'}>
      <div className="dock-row dock-dialog-title">
        <h2 id={id + '-title'}>{title}</h2>
        <button type="button" className="dock-icon" aria-label="Close" onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  )
}

type TrackingStatus = { tracking: boolean | null; zoom: TrackingZoom | null }

function useTrackingStatus() {
  const [status, setStatus] = useState<TrackingStatus>()
  const [flash, setFlash] = useState(0)
  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    let previousZoom: TrackingZoom | null = null
    async function refresh(): Promise<void> {
      const next = await control<TrackingStatus>('tracking-status').catch(() => ({ tracking: null, zoom: null }))
      if (!mounted) return
      if (next.zoom && previousZoom && next.zoom !== previousZoom) setFlash((value) => value + 1)
      previousZoom = next.zoom
      setStatus(next)
      timer = setTimeout(() => void refresh(), 1_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [])
  return { status, flash }
}

function TrackingZoomMenu({ observedZoom }: { observedZoom: TrackingZoom | null | undefined }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [zoom, setZoom] = useState<TrackingZoom | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = TRACKING_ZOOM_CHOICES.find((choice) => choice.value === zoom)?.label
  useEffect(() => { if (observedZoom !== undefined) setZoom(observedZoom) }, [observedZoom])

  async function refresh(next?: TrackingZoom): Promise<void> {
    setBusy(true)
    setError('')
    try {
      setZoom(await control<TrackingZoom | null>('tracking-zoom', next === undefined ? {} : { zoom: next }))
      if (next !== undefined) dialog.current?.close()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button className="dock-text" type="button" aria-haspopup="dialog" disabled={busy}
        onClick={() => { dialog.current?.showModal(); void refresh() }}>
        Auto Zoom{selected && ` · ${selected}`} <Icon name="down" />
      </button>
      <DockDialog id="dock-tracking-zoom" title="Auto Zoom" dialog={dialog}>
        <div className="dock-tracking-choices">
          {TRACKING_ZOOM_CHOICES.map(({ value, label }) => (
            <button key={value} type="button" className="dock-key dock-tracking-choice"
              aria-pressed={zoom === value} disabled={busy} onClick={() => void refresh(value)}>
              {label}{zoom === value && <Icon name="check" />}
            </button>
          ))}
        </div>
        {error && <p className="dock-notice" role="alert">{error}</p>}
      </DockDialog>
    </>
  )
}

function XboxControllerGuide() {
  return (
    <div className="obs-controller-guide">
      <div className="obs-controller-diagram" aria-hidden="true">
        <span className="obs-controller-body" />
        <kbd className="obs-stick obs-left-stick">L</kbd>
        <kbd className="obs-stick obs-right-stick">R</kbd>
        <kbd className="obs-menu-button">≡</kbd>
        {presets.map((button) => <kbd key={button} className="obs-face-button" data-button={button}>{button}</kbd>)}
      </div>
      <dl>
        <dt>Left stick</dt><dd>Pan and tilt. Invert Y reverses tilt.</dd>
        <dt>Right stick</dt><dd>Pan left or right. Push up to zoom in and down to zoom out.</dd>
        <dt>Menu / Start</dt><dd>Toggle Auto tracking.</dd>
        <dt>LB / RB</dt><dd>Step Auto Zoom tighter or wider.</dd>
        <dt>Presets</dt><dd>A, B, X and Y recall presets 1, 2, 3 and 4.</dd>
      </dl>
      <p>On a Logitech F310, turn Mode off if the left stick acts like the D-pad.</p>
    </div>
  )
}

const motionAxes = [
  ['pan', 'Pan speed'],
  ['tilt', 'Tilt speed'],
  ['zoom', 'Zoom speed'],
] as const

type MotionSettings = { speeds: XboxMotionSpeeds; defaults: XboxMotionSpeeds }

function MovementSpeeds() {
  const dialog = useRef<HTMLDialogElement>(null)
  const revision = useRef(0)
  const saving = useRef<Promise<MotionSettings> | null>(null)
  const [settings, setSettings] = useState<MotionSettings | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function request(speeds?: XboxMotionSpeeds | null): Promise<void> {
    const id = ++revision.current
    const current = () => revision.current === id && dialog.current?.open
    setPending(true)
    setError('')
    setNotice(speeds === undefined ? 'Loading speeds…' : 'Saving speeds…')
    try {
      // Reopening after a quick Save and Close must read the committed values.
      if (saving.current) await saving.current.catch(() => undefined)
      if (!current()) return
      const response = control<MotionSettings>('camera-motion', speeds === undefined ? {} : { speeds })
      if (speeds !== undefined) saving.current = response
      const result = await response
      if (!current()) return
      setSettings(result)
      setNotice(speeds === undefined ? '' : speeds === null ? 'Default speeds restored.' : 'Speeds saved.')
    } catch (err) {
      if (!current()) return
      setNotice('')
      setError((err as Error).message)
    } finally {
      if (speeds !== undefined) saving.current = null
      if (current()) setPending(false)
    }
  }

  return (
    <>
      <button type="button" className="dock-text" aria-haspopup="dialog" onClick={() => {
        setSettings(null)
        dialog.current?.showModal()
        void request()
      }}>
        <Icon name="sliders" />Movement speeds
      </button>
      <DockDialog id="dock-movement" title="Movement speeds" dialog={dialog}>
        <p>Both sticks pan. The left stick tilts and the right stick zooms.</p>
        {settings && (
          <form onSubmit={(event) => {
            event.preventDefault()
            if (!pending) void request(settings.speeds)
          }}>
            <fieldset className="dock-motion" disabled={pending}>
              {motionAxes.map(([axis, label]) => {
                const { min, max } = XBOX_MOTION_LIMITS[axis]
                const value = settings.speeds[axis]
                return (
                  <div key={axis}>
                    <label htmlFor={'speed-' + axis}>{label}
                      <span aria-hidden="true"><b>{value}</b> / {max}</span>
                    </label>
                    <input id={'speed-' + axis} type="range" min={min} max={max} step={1} value={value}
                      onChange={(event) => {
                        setSettings({ ...settings, speeds: { ...settings.speeds, [axis]: event.target.valueAsNumber } })
                        setNotice('')
                      }} />
                  </div>
                )
              })}
              <p id="speed-defaults">Defaults are pan {settings.defaults.pan}, tilt {settings.defaults.tilt} and zoom {settings.defaults.zoom}.</p>
              <div className="dock-buttons">
                <button type="button" className="dock-key" aria-describedby="speed-defaults"
                  onClick={() => void request(null)}>Reset</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </fieldset>
          </form>
        )}
        <p role="status">{notice}</p>
        <p role="alert">{error}</p>
        {error && !settings && <button type="button" className="dock-key" onClick={() => void request()}>Retry</button>}
      </DockDialog>
    </>
  )
}

const bookStates: Record<FlipBook['state'], string> = {
  ready: 'Ready',
  deferred: 'Saved for later',
  processing: 'Building',
  failed: 'Failed',
}

const bookDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function formatBookDate(startedAt: number): string {
  const date = new Date(startedAt)
  return Number.isNaN(date.getTime()) ? 'OBS recording' : bookDate.format(date)
}

function ObsPlugin() {
  const capture = useStationCapture(client)
  const { status, statusError, writing, notice: captureNotice, busy: captureBusy, act: captureAction } = capture
  const [host, setHost] = useState('')
  const [notice, setNotice] = useState('')
  const [settingsNotice, setSettingsNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [inverted, setInverted] = useState<boolean | null>(null)
  const [savingInvert, setSavingInvert] = useState(false)
  const [showControls, setShowControls] = useState(false)
  const [showAlerts, setShowAlerts] = useState(0)
  const [morePresets, setMorePresets] = useState(false)
  const [openBookId, setOpenBookId] = useState<string | null>(null)
  const showFrame = useRef<HTMLIFrameElement>(null)
  const cameraTab = useRef<HTMLButtonElement>(null)
  const showTab = useRef<HTMLButtonElement>(null)
  const settingsDialog = useRef<HTMLDialogElement>(null)
  const guideDialog = useRef<HTMLDialogElement>(null)
  const bookDialog = useRef<HTMLDialogElement>(null)
  const openedBook = status?.books.find(({ id }) => id === openBookId)
  const { status: tracking, flash: zoomFlash } = useTrackingStatus()
  const trackingLabel = tracking === undefined ? 'Checking' : tracking.tracking === null ? 'Unavailable' : tracking.tracking ? 'On' : 'Off'
  const zoomLabel = TRACKING_ZOOM_CHOICES.find(({ value }) => value === tracking?.zoom)?.label

  useEffect(() => {
    void control<string>('camera-host').then(setHost, (error: Error) => setSettingsNotice(error.message))
    const readInvert = (): void => {
      void control<boolean>('camera-invert-y').then(setInverted, (error: Error) => setNotice(error.message))
    }
    readInvert()
    window.addEventListener('focus', readInvert)
    return () => window.removeEventListener('focus', readInvert)
  }, [])
  useEffect(() => {
    function receiveShowAlerts(event: MessageEvent): void {
      if (event.origin !== location.origin || event.source !== showFrame.current?.contentWindow ||
          event.data?.type !== 'broadcastbuddy-show-alerts') return
      const count: unknown = event.data.unacknowledged
      if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) setShowAlerts(count)
    }
    window.addEventListener('message', receiveShowAlerts)
    return () => window.removeEventListener('message', receiveShowAlerts)
  }, [])

  async function act(action: () => Promise<unknown>, message: string, report = setNotice): Promise<void> {
    setBusy(true)
    report('')
    try {
      await action()
      report(message)
    } catch (error) {
      report((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function saveInvert(next: boolean): Promise<void> {
    setSavingInvert(true)
    setNotice('')
    try { setInverted(await control<boolean>('camera-invert-y', { inverted: next })) }
    catch (error) { setNotice((error as Error).message) }
    finally { setSavingInvert(false) }
  }

  function moveTabs(event: KeyboardEvent<HTMLDivElement>): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? false : event.key === 'End' ? true : !showControls
    setShowControls(next)
    const tab = next ? showTab : cameraTab
    tab.current?.focus()
  }

  function presetButton(preset: number, button?: typeof presets[number]) {
    return (
      <button key={preset} type="button" className="dock-key" disabled={busy}
        aria-label={button ? 'Recall preset ' + preset + ', gamepad ' + button : 'Recall preset ' + preset}
        onClick={() => void act(() => control('camera-preset', { preset }), 'Preset ' + preset + ' requested.')}>
        {preset}
        {button && <kbd data-button={button} aria-hidden="true">{button}</kbd>}
      </button>
    )
  }

  return (
    <main className="obs-dock">
      <header className="dock-header">
        <h1>
          <svg aria-hidden="true" viewBox="0 0 30 30"><path d="M5.3 6.4a13 13 0 0 0 0 17.2M24.7 6.4a13 13 0 0 1 0 17.2M9.1 9.5a8 8 0 0 0 0 11M20.9 9.5a8 8 0 0 1 0 11" />
            <circle cx="15" cy="15" r="3.45" fill="currentColor" stroke="none" /></svg>
          BroadcastBuddy
        </h1>
        <button type="button" className="dock-icon" aria-label="Camera and capture settings" aria-haspopup="dialog"
          onClick={() => settingsDialog.current?.showModal()}><Icon name="gear" /></button>
      </header>
      <div className="dock-tracking-status" role="status" data-tracking={tracking?.tracking === true}>
        <span><Icon name="track" />Auto tracking <strong>{trackingLabel}</strong></span>
        {zoomLabel && <span key={zoomFlash} className={zoomFlash ? 'dock-zoom-confirmed' : undefined} aria-label={'Auto Zoom ' + zoomLabel}>{zoomLabel}</span>}
      </div>
      <div className="dock-tabs" role="tablist" aria-label="BroadcastBuddy" onKeyDown={moveTabs}>
        <button type="button" id="camera-tab" ref={cameraTab} role="tab" aria-selected={!showControls}
          aria-controls="camera-panel" tabIndex={showControls ? -1 : 0} onClick={() => setShowControls(false)}>
          <Icon name="camera" />Camera &amp; photos
        </button>
        <button type="button" id="show-tab" ref={showTab} role="tab" aria-selected={showControls}
          aria-controls="show-panel" tabIndex={showControls ? 0 : -1} onClick={() => setShowControls(true)}>
          <Icon name="sliders" />Show controls
          {showAlerts > 0 && <span className="dock-alert" aria-label={showAlerts === 1 ? '1 alert' : showAlerts + ' alerts'}>{showAlerts}</span>}
        </button>
      </div>
      <CaptureSummary status={status} error={statusError} />
      <div id="show-panel" className="dock-show-panel" role="tabpanel" aria-labelledby="show-tab" hidden={!showControls}>
        <iframe ref={showFrame} src="/show-controls" title="BroadcastBuddy show controls" />
      </div>
      <div id="camera-panel" role="tabpanel" aria-labelledby="camera-tab" hidden={showControls}>
        <section className="dock-section">
          <div className="dock-row"><h2>Camera controls</h2><TrackingZoomMenu observedZoom={tracking?.zoom} /></div>
          <div className="dock-buttons">
            <button type="button" className="dock-key" disabled={busy}
              onClick={() => void act(() => control('camera-home'), 'Home requested.')}><Icon name="home" />Home</button>
            <button type="button" className="dock-key" disabled={busy}
              onClick={() => void act(() => control('tracking-on'), 'Auto tracking is on.')}><Icon name="track" />Track</button>
            <button type="button" className="dock-key" disabled={busy}
              onClick={() => void act(() => control('tracking-off'), 'Auto tracking is off.')}><Icon name="stop" />Stop tracking</button>
          </div>
          <div className="dock-row dock-presets-heading">
            <h3>Presets</h3>
            <button type="button" className="dock-text" aria-expanded={morePresets} aria-controls="more-presets"
              aria-label="Presets 5 to 8" onClick={() => setMorePresets((value) => !value)}>5–8 <Icon name="down" /></button>
          </div>
          <div className="dock-keys">{presets.map((button, index) => presetButton(index + 1, button))}</div>
          <div className="dock-keys" id="more-presets" hidden={!morePresets}>{[5, 6, 7, 8].map((preset) => presetButton(preset))}</div>
          <p className="dock-notice" role="status">{notice}</p>
        </section>
        <section className="dock-section dock-gamepad">
          <div className="dock-row">
            <h2>Gamepad</h2>
            <button type="button" className="dock-text" aria-haspopup="dialog" onClick={() => guideDialog.current?.showModal()}>
              <Icon name="book" />Controller guide
            </button>
          </div>
          <dl className="dock-cues">
            <div className="dock-row"><dt><span aria-hidden="true">L</span>Left stick</dt><dd>Pan &amp; tilt</dd></div>
            <div className="dock-row"><dt><span aria-hidden="true">R</span>Right stick</dt><dd>Pan &amp; zoom</dd></div>
            <div className="dock-row"><dt><span className="dock-menu"><Icon name="menu" /></span>Menu / Start</dt><dd>Auto tracking</dd></div>
            <div className="dock-row"><dt>LB / RB</dt><dd>Zoom tighter / wider</dd></div>
          </dl>
          <div className="dock-row dock-invert-row">
            <MovementSpeeds />
            <label className="dock-switch">
              Invert Y
              <input type="checkbox" role="switch" aria-label="Invert Y (left-stick tilt)" checked={inverted ?? false}
                disabled={inverted === null || savingInvert} onChange={(event) => void saveInvert(event.target.checked)} />
              <span aria-hidden="true" />
            </label>
          </div>
        </section>
        <section className="dock-section">
          <div className="dock-row">
            <h2>Flip books</h2>
            {status?.directory && <button type="button" className="dock-text" disabled={captureBusy}
              onClick={() => void captureAction(() => client.stationOpenFolder())}><Icon name="folder" />Open folder</button>}
          </div>
          {status?.books.map((book) => (
            <button key={book.id} type="button" className="dock-book" aria-haspopup="dialog" onClick={() => {
              setOpenBookId(book.id)
              bookDialog.current?.showModal()
            }}>
              <Icon name="film" />
              <span className="dock-book-date">
                <b>{formatBookDate(book.startedAt)}</b>
                {book.frames !== undefined && <small>{book.frames.toLocaleString()} frames</small>}
              </span>
              <span className="dock-book-state" data-state={book.state}>
                {book.state === 'ready' && <Icon name="check" />}{bookStates[book.state]}
              </span>
              <Icon name="right" />
            </button>
          ))}
          {status && status.books.length === 0 && <p className="dock-empty">Finished OBS recordings will appear here.</p>}
          <p className="dock-notice" role="status">{captureNotice}</p>
        </section>
      </div>

      <DockDialog id="dock-controller-guide" title="Controller guide" dialog={guideDialog}>
        <XboxControllerGuide />
      </DockDialog>
      <DockDialog id="dock-camera-settings" title="Camera & capture" dialog={settingsDialog}>
        <form className="dock-settings-form" onSubmit={(event) => {
          event.preventDefault()
          void act(async () => setHost(await control<string>('camera-host', { host })), 'Camera host saved.', setSettingsNotice)
        }}>
          <label className="settings-field">PTZ camera host
            <input value={host} onChange={(event) => setHost(event.target.value)} required />
          </label>
          <button type="submit" className="dock-key" disabled={busy}>Save camera host</button>
          <button type="button" className="dock-key" disabled={busy} onClick={() => void act(
            () => control('obs-source'), 'Camera source available in the OBS program scene.', setSettingsNotice
          )}>Add camera to OBS scene</button>
          <button type="button" className="dock-key" disabled={busy}
            onClick={() => void act(() => control('open-companion'), '', setSettingsNotice)}>More BroadcastBuddy controls</button>
        </form>
        {writing && <p className="dock-empty">Capture settings unlock after recording and flip book processing finish.</p>}
        <div className="station-capture dock-settings-capture">
          <StationCaptureSettingsFields client={client} capture={capture} />
        </div>
        <p className="dock-notice" role="status">{settingsNotice}</p>
        <p className="dock-notice" role="status">{captureNotice}</p>
      </DockDialog>
      <DockDialog id="dock-flip-book" title={openedBook ? formatBookDate(openedBook.startedAt) : 'Flip book'}
        dialog={bookDialog} onClose={() => setOpenBookId(null)}>
        {openedBook ? (
          <>
            <p className="dock-book-filename">{openedBook.obsRecording.split(/[/\\]/).pop()}</p>
            {openedBook.captureNotice && <p role="status">{openedBook.captureNotice}</p>}
            {openedBook.state === 'ready' && <FlipBookPlayer key={openedBook.id} book={openedBook} client={client}
              browseUrl={'/media/' + encodeURIComponent(openedBook.id) + '?key=' + key} />}
            {openedBook.state === 'processing' && <p role="status">Preparing the 60 fps browse copy…</p>}
            {openedBook.state === 'deferred' && <>
              <button type="button" className="dock-key" disabled={captureBusy || status?.recording}
                onClick={() => void captureAction(() => client.stationRetry(openedBook.id), 'Flipbook build requested.')}>
                Build flipbook
              </button>
              <p className="dock-notice" role="status">{captureNotice}</p>
            </>}
            {openedBook.state === 'failed' && <>
              <p role="status">{openedBook.error || 'The flip book could not be built.'}</p>
              {openedBook.retryable !== false && <button type="button" className="dock-key" disabled={captureBusy}
                onClick={() => void captureAction(() => client.stationRetry(openedBook.id), 'Flip book retry requested.')}>
                Retry flip book
              </button>}
              <p className="dock-notice" role="status">{captureNotice}</p>
            </>}
          </>
        ) : <p>The flip book is no longer available.</p>}
      </DockDialog>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<ObsPlugin />)
