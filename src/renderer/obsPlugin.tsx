import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import {
  PRESET_HOLD_MS, TRACKING_MODE_CHOICES, TRACKING_SPEED_CHOICES, TRACKING_ZOOM_CHOICES,
  type CameraBatteryStatus, type CameraTrackingMode, type DockEventAudience, type PresetFeedback,
  type PresetGesture, type StreamPreset, type StreamPresetStatus, type TrackingMode, type TrackingSpeed, type TrackingZoom,
} from '../shared/obsPlugin'
import type { StationCaptureStatus } from '../shared/stationCapture'
import { XBOX_MOTION_LIMITS, type XboxMotionSpeeds } from '../shared/xboxMotion'
import type { Tail2ExposureCompensation, Tail2Image, Tail2ImageChange } from '../shared/tail2Image'
import { DockExposureSlider, DockImageControls } from './components/DockImageControls'
import { DockCameraAudio } from './components/DockCameraAudio'
import { DockStreamPreset } from './components/DockStreamPreset'
import { DockScreen } from './components/DockScreen'
import { CAMERA_IDS, type CameraId, type ScreenChange, type ScreenStatus } from '../shared/screenShow'
import { viewerIssues } from './lib/viewerIssues'
import {
  photoCaptureLabel, StationCaptureSettingsFields, useStationCapture, type StationCaptureSettingsClient,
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
    signal: action === 'camera-audio-peak' ? AbortSignal.timeout(1_500) : action === 'event-audience' ? AbortSignal.timeout(12_000)
      : action === 'status' || action === 'tracking-status' || action === 'preset-feedback'
        ? AbortSignal.timeout(10_000) : undefined,
  })
  if (response.status === 401) throw new Error('Reopen OBS to reconnect this dock.')
  const body = await response.json()
  if (!response.ok) throw new Error(body.error ?? 'The companion could not complete this action.')
  return body.result
}

const requestCameraImage = (image?: Tail2ImageChange) => control<Tail2Image>('camera-image', { image })
const requestExposure = (ev?: number) => control<Tail2ExposureCompensation>('camera-ev', { ev })
const readCameraPeak = () => control<number | null>('camera-audio-peak')
const requestCameraVolume = (volume?: number) => control<number>('camera-audio-volume', { volume })
const requestStreamPreset = (mode?: StreamPreset, profileRevision?: number) => control<StreamPresetStatus>('stream-preset', { mode, profileRevision })

const requestScreen = (change?: ScreenChange) => control<ScreenStatus | null>('screen', { change })

type CameraEntry = { id: CameraId; host: string; live: boolean; saving: boolean; card: 'recording' | 'refused' | null; error?: string }
type CameraList = { selected: CameraId; pair: boolean; cameras: CameraEntry[] }

function useCameras() {
  const [list, setList] = useState<CameraList | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh(): Promise<void> {
      const next = await control<CameraList>('cameras').catch(() => null)
      if (!mounted) return
      if (next) setList(next)
      timer = setTimeout(() => void refresh(), 1_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [])
  async function select(camera: CameraId): Promise<void> {
    setError('')
    try { setList(await control<CameraList>('cameras', { camera })) }
    catch (failure) { setError((failure as Error).message) }
  }
  async function setPair(pair: boolean): Promise<void> {
    setError('')
    try { setList(await control<CameraList>('camera-pair', { pair })) }
    catch (failure) { setError((failure as Error).message) }
  }
  const canPair = [1, 2].every((id) => list?.cameras.some((camera) => camera.id === id && camera.host))
  return { list, error, select, setPair, canPair, pair: canPair && list?.pair === true }
}

/** Gamepad on cameras 1 and 2 together, or on the one picked under Control. */
function GamepadCameras({ cameras }: { cameras: ReturnType<typeof useCameras> }) {
  if (!cameras.canPair) return null
  return (
    <div className="dock-screen-cameras dock-camera-select" role="group" aria-label="Cameras on the gamepad">
      <span>Pad</span>
      <button type="button" className="dock-key" aria-pressed={cameras.pair} onClick={() => void cameras.setPair(true)}>1 + 2</button>
      <button type="button" className="dock-key" aria-pressed={!cameras.pair} onClick={() => void cameras.setPair(false)}>One</button>
    </div>
  )
}

/** Which camera the controls below (and the gamepad) drive. Hidden with a single camera. */
function CameraSelect({ cameras }: { cameras: ReturnType<typeof useCameras> }) {
  const set = cameras.list?.cameras.filter((camera) => camera.host) ?? []
  if (set.length < 2) return null
  return (
    <div className="dock-screen-cameras dock-camera-select" role="group" aria-label="Camera being controlled">
      <span>Control</span>
      {set.map((camera) => (
        <button key={camera.id} type="button" className="dock-key" aria-pressed={cameras.list?.selected === camera.id}
          aria-label={'Control camera ' + camera.id} onClick={() => void cameras.select(camera.id)}>{camera.id}</button>
      ))}
    </div>
  )
}

/** Files and card recording per camera, only worth a line when something is recording or wrong. */
function CameraFeeds({ cameras }: { cameras: ReturnType<typeof useCameras> }) {
  const lines = (cameras.list?.cameras ?? []).filter((camera) => camera.host).flatMap((camera) => [
    camera.saving ? `Camera ${camera.id}: saving its own file` : '',
    camera.card === 'recording' ? `Camera ${camera.id}: card recording` : '',
    camera.card === 'refused' ? `Camera ${camera.id}: CARD NOT RECORDING` : '',
    camera.id > 1 && camera.error ? `Camera ${camera.id}: ${camera.live ? camera.error : 'no picture'}` : '',
  ]).filter(Boolean)
  if (!lines.length && !cameras.error) return null
  return <ul className="dock-camera-feeds" aria-label="Camera recording">
    {lines.map((line) => <li key={line} data-bad={/NOT|no picture|Disk|Could not/.test(line)}>{line}</li>)}
    {cameras.error && <li data-bad="true">{cameras.error}</li>}
  </ul>
}

function CameraHostFields({ notify }: { notify: (message: string) => void }) {
  const [hosts, setHosts] = useState<Record<CameraId, string>>({ 1: '', 2: '', 3: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    for (const camera of CAMERA_IDS) {
      void control<string>('camera-host', { camera }).then((host) => setHosts((all) => ({ ...all, [camera]: host })),
        (failure: Error) => notify(failure.message))
    }
  }, [notify])
  async function run(camera: CameraId, find: boolean): Promise<void> {
    setBusy(true)
    notify(find ? `Looking for camera ${camera}…` : '')
    try {
      const host = find ? await control<string>('camera-find', { camera }) : hosts[camera]
      const saved = await control<string>('camera-host', { camera, host })
      setHosts((all) => ({ ...all, [camera]: saved }))
      notify(saved ? `Camera ${camera} is ${saved}.` : `Camera ${camera} removed.`)
    } catch (failure) {
      notify((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <>{CAMERA_IDS.map((camera) => (
    <form key={camera} className="dock-settings-form" onSubmit={(event) => { event.preventDefault(); void run(camera, false) }}>
      <label className="settings-field">Camera {camera} address
        <input value={hosts[camera]} required={camera === 1} placeholder={camera === 1 ? undefined : 'Not used'}
          onChange={(event) => setHosts({ ...hosts, [camera]: event.target.value })} />
      </label>
      <div className="dock-buttons">
        <button type="submit" className="dock-key" disabled={busy}>Save camera {camera}</button>
        <button type="button" className="dock-key" disabled={busy} onClick={() => void run(camera, true)}>Find camera {camera}</button>
      </div>
    </form>
  ))}</>
}

const client: StationCaptureSettingsClient = {
  stationStatus: () => control('status'),
  stationConfigure: (config) => control('configure', { config }),
  stationChooseFolder: () => control('choose-folder'),
}

const presets = ['A', 'B', 'X', 'Y'] as const
const dockTabs = ['camera', 'show', 'event'] as const

const iconPaths = {
  gear: 'M10 2h4l.65 2.3 2.6 1.5 2.3-.55 2 3.5-1.6 1.75v3l1.6 1.75-2 3.5-2.3-.55-2.6 1.5L14 22h-4l-.65-2.3-2.6-1.5-2.3.55-2-3.5 1.6-1.75v-3L2.45 8.75l2-3.5 2.3.55 2.6-1.5Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  camera: 'M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm12 5 6-3.5v11L16 14',
  sliders: 'M4 7h8m4 0h4M4 17h4m4 0h8M14 4v6M10 14v6',
  home: 'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2z',
  track: 'M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3 M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z',
  stop: 'M7 4.5h10a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5Z',
  down: 'm6 9 6 6 6-6',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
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
  const hint = error || status?.feedNotice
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
      <div className="dock-feed">Tail 2 <span>{error ? 'Status unavailable' : status ? feedLabels[status.feed] : 'Connecting'}</span></div>
      <strong>{capture ? photoCaptureLabel[capture] : error ? '4K capture status unavailable' : 'Reading capture status…'}</strong>
      {battery === null && <p>Battery unavailable</p>}
      {battery && <p>{[`Battery ${battery.percent}%`, power,
        battery.temperatureC === undefined ? undefined : `${battery.temperatureC}°C`].filter(Boolean).join(' · ')}</p>}
      {hint && <p>{hint}</p>}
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
    <dialog id={id} ref={dialog} aria-labelledby={id + '-title'} onClose={onClose}>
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

type TrackingStatus = { mode: CameraTrackingMode | null; zoom: TrackingZoom | null }

function useTrackingStatus() {
  const [status, setStatus] = useState<TrackingStatus>()
  const [flash, setFlash] = useState(0)
  const modeRevision = useRef(0)
  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    let previousZoom: TrackingZoom | null = null
    async function refresh(): Promise<void> {
      const revision = modeRevision.current
      const next = await control<TrackingStatus>('tracking-status').catch(() => ({ mode: null, zoom: null }))
      if (!mounted) return
      if (next.zoom && previousZoom && next.zoom !== previousZoom) setFlash((value) => value + 1)
      previousZoom = next.zoom
      setStatus((previous) => revision === modeRevision.current ? next : { mode: previous?.mode ?? null, zoom: next.zoom })
      timer = setTimeout(() => void refresh(), 1_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [])
  function confirmMode(mode: CameraTrackingMode) {
    modeRevision.current++
    setStatus((previous) => ({ mode, zoom: previous?.zoom ?? null }))
  }
  return { status, flash, confirmMode }
}

function useDockEvent() {
  const [eventId, setEventId] = useState<string>()
  const [streamId, setStreamId] = useState('')
  const resolvedStream = useRef('')
  const [streams, setStreams] = useState<DockEventAudience['streams']>([])
  const [audience, setAudience] = useState<DockEventAudience | null>(null)
  const [error, setError] = useState('')
  const [connectionRevision, setConnectionRevision] = useState(0)

  useEffect(() => {
    let mounted = true
    void control<string>('event-audience-config').then((value) => {
      if (mounted) setEventId(value)
    }, (failure: Error) => { if (mounted) setError(failure.message) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (!eventId) return
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const snapshot = await control<DockEventAudience>('event-audience', {
          eventId, streamId: streamId || resolvedStream.current || undefined,
        })
        if (!mounted) return
        resolvedStream.current = snapshot.selected.id
        setStreams(snapshot.streams)
        setAudience(snapshot)
        setError('')
      } catch (failure) {
        if (!mounted) return
        setAudience(null)
        setError((failure as Error).message)
      } finally {
        if (mounted) timer = setTimeout(() => void refresh(), 5_000)
      }
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [connectionRevision, eventId, streamId])

  const current = audience && (!streamId || audience.selected.id === streamId) ? audience : null
  return {
    eventId, error, current, streams,
    selectedStreamId: streamId || resolvedStream.current || streams[0]?.id || '',
    selectStream(value: string) {
      setError('')
      setAudience(null)
      setStreamId(value)
    },
    async selectEvent(input: string) {
      const value = await control<string>('event-audience-config', { eventId: input })
      resolvedStream.current = ''
      setAudience(null)
      setStreams([])
      setStreamId('')
      setError('')
      setEventId(value)
      setConnectionRevision((revision) => revision + 1)
    },
  }
}

type DockEvent = ReturnType<typeof useDockEvent>

function BroadcastAlerts({ monitor, openChat }: { monitor: DockEvent; openChat: () => void }) {
  const { eventId, current, error } = monitor
  const show = current?.streams.find(({ id }) => id === current.selected.id)
  const showTime = show?.scheduledStart && Number.isFinite(Date.parse(show.scheduledStart))
    ? new Date(show.scheduledStart).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null
  let connection = 'Checking event'
  let tone = 'wait'
  if (error) { connection = 'Event monitor unavailable'; tone = 'warn' }
  else if (eventId === '') connection = 'Event monitor · Connect'
  else if (current?.destination === 'mismatch') { connection = 'Wrong OBS destination'; tone = 'warn' }
  else if (current?.obs?.reconnecting) { connection = 'OBS reconnecting'; tone = 'warn' }
  else if (current?.cloudflare.live === true) {
    connection = current.destination === 'match' && current.obs?.streaming ? 'Live on Cloudflare' : 'Cloudflare live · OBS unverified'
    tone = current.destination === 'match' && current.obs?.streaming ? 'live' : 'warn'
  } else if (current?.cloudflare.live === false) {
    if (current.obs?.streaming) { connection = 'Cloudflare awaiting feed'; tone = 'warn' }
    else connection = current.destination === 'match' ? 'Destination verified · Off air' : 'Off air · Destination unverified'
  } else if (current) {
    connection = current.destination === 'match' ? 'Destination verified · Feed unknown' : 'Cloudflare status unavailable'
    tone = 'warn'
  }

  const chat = current?.messages ?? []
  const flagged = chat.map((message) => ({ message, issues: viewerIssues(message.text) })).filter(({ issues }) => issues.length)
  const issue = flagged.at(-1)
  const preview = issue?.message ?? chat.at(-1)
  return <section className="dock-broadcast-alerts" aria-label="Broadcast and viewer alerts">
    <div className="dock-broadcast-status" data-tone={tone} role="status" title={error || show?.title}>
      <strong>{connection}</strong>
      {showTime && show?.scheduledStart ? <time dateTime={show.scheduledStart} title={show.title}>{showTime}</time>
        : show && <span title={show.title}>{show.title}</span>}
      {showTime && show && show.title !== showTime && <span className="dock-broadcast-title">{show.title}</span>}
    </div>
    {preview && current?.selected.chatEnabled && <button type="button" className="dock-chat-preview"
      data-issue={Boolean(issue)} onClick={openChat} aria-label="Open viewer chat">
      <span className="dock-chat-label">{issue ? `${issue.issues.join(' / ')} report` : 'Viewer chat'}</span>
      <span className="dock-chat-text" title={`${preview.author}: ${preview.text}`}>{preview.author}: {preview.text}</span>
    </button>}
  </section>
}

function EventPanel({ monitor }: { monitor: DockEvent }) {
  const { eventId, error, current, streams, selectedStreamId, selectStream, selectEvent } = monitor
  const [eventInput, setEventInput] = useState('')
  const [actionError, setActionError] = useState('')
  useEffect(() => { setEventInput(eventId ?? '') }, [eventId])
  const live = current?.cloudflare.live
  const liveViewers = current?.cloudflare.viewers ?? null
  return (
    <section className="dock-section dock-event" aria-label="Event monitor">
      {streams.length > 0 && <label className="dock-event-choice">Show
        <select value={selectedStreamId} onChange={(event) => {
          setActionError('')
          selectStream(event.target.value)
        }}>
          {streams.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>}
      {error && <p className="dock-notice" role="status">{error}</p>}
      {!current && !error && eventId && <p className="dock-notice" role="status">Checking the selected show…</p>}
      {current && <>
        <div className="dock-row dock-event-viewers">
          <strong>{liveViewers !== null ? `${liveViewers} live ${liveViewers === 1 ? 'viewer' : 'viewers'}`
            : live === false ? 'Waiting for live feed' : 'Live viewer count unavailable'}</strong>
          <span data-live={live === true}>{live === true ? 'Live' : live === false ? 'Off air' : 'Status unavailable'}</span>
        </div>
        <p className="dock-event-caption">Cloudflare Stream</p>
        <div className="dock-row">
          <h2 id="dock-viewer-chat" tabIndex={-1}>Viewer chat</h2>
          {current.selected.watchSlug && <button type="button" className="dock-text" onClick={() => {
            setActionError('')
            void control('event-audience-watch', { eventId, streamId: current.selected.id }).catch((failure: Error) => setActionError(failure.message))
          }}>Open watch page</button>}
        </div>
        {!current.selected.chatEnabled ? <p className="dock-event-caption">Chat is off for this show.</p>
          : current.messages.length === 0 ? <p className="dock-event-caption">No messages yet.</p>
            : <ol className="dock-event-messages" aria-label="Recent viewer messages">
              {[...current.messages].reverse().map(({ id, author, text, createdAt }) => {
                const issues = viewerIssues(text)
                return <li key={id} data-issue={Boolean(issues.length)}><strong>{author}</strong><time dateTime={createdAt}>
                  {new Date(createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </time>{issues.length > 0 && <span className="dock-chat-label">{issues.join(' / ')} report</span>}
                  <p>{text}</p></li>
              })}
            </ol>}
      </>}
      {actionError && <p className="dock-notice" role="status">{actionError}</p>}
      <details className="dock-event-config" open={eventId === '' || undefined}>
        <summary>Event connection</summary>
        <form onSubmit={(event) => {
          event.preventDefault()
          setActionError('')
          void selectEvent(eventInput).catch((failure: Error) => setActionError(failure.message))
        }}>
          <label className="dock-event-choice">CommandCentered event ID
            <input value={eventInput} onChange={(event) => setEventInput(event.target.value)} required />
          </label>
          <button type="submit" className="dock-key">Use event</button>
        </form>
      </details>
    </section>
  )
}

type DockPresetPress = {
  preset: number
  input: number | string
  ready: Promise<boolean>
  timer?: ReturnType<typeof setTimeout>
  submitted: boolean
}

function useDockPresets() {
  const activePress = useRef<DockPresetPress | null>(null)
  const [feedback, setFeedback] = useState<PresetFeedback | null>(null)
  const [error, setError] = useState('')

  async function gesture(preset: number, action: PresetGesture): Promise<boolean> {
    try {
      await control('preset-gesture', { preset, gesture: action })
      return true
    } catch {
      setError(`Preset ${preset} controls unavailable.`)
      return false
    }
  }

  function finish(action: 'recall' | 'cancel', input?: number | string): void {
    const press = activePress.current
    if (!press || (input !== undefined && input !== press.input)) return
    activePress.current = null
    clearTimeout(press.timer)
    if (!press.submitted) void press.ready.then((ready) => ready && gesture(press.preset, action))
  }

  function start(preset: number, input: number | string): void {
    if (activePress.current) return
    setError('')
    const press: DockPresetPress = { preset, input, submitted: false, ready: gesture(preset, 'hold') }
    activePress.current = press
    void press.ready.then((ready) => {
      if (!ready || activePress.current !== press) return
      press.timer = setTimeout(() => {
        if (activePress.current !== press) return
        press.submitted = true
        void gesture(preset, 'save')
      }, PRESET_HOLD_MS)
    })
  }

  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    const cancel = () => finish('cancel')
    async function refresh(): Promise<void> {
      const next = await control<PresetFeedback | null>('preset-feedback').catch(() => null)
      if (!mounted) return
      setFeedback((current) => current?.at === next?.at && current?.phase === next?.phase && current?.preset === next?.preset ? current : next)
      timer = setTimeout(() => void refresh(), 150)
    }
    window.addEventListener('blur', cancel)
    void refresh()
    return () => {
      mounted = false
      clearTimeout(timer)
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [])

  return { activePress, feedback, error, start, finish, gesture }
}

function TrackingModeMenu({ mode, confirmMode }: {
  mode: CameraTrackingMode | null | undefined
  confirmMode: (mode: CameraTrackingMode) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const speedRevision = useRef(0)
  const writingSpeed = useRef(false)
  const [open, setOpen] = useState(false)
  const [speed, setSpeed] = useState<TrackingSpeed | null>(null)
  const [draft, setDraft] = useState<Extract<TrackingSpeed, { speed: 'customized' }> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      const revision = speedRevision.current
      if (!writingSpeed.current) {
        const confirmed = await control<TrackingSpeed | null>('tracking-speed').catch(() => null)
        if (mounted && revision === speedRevision.current) setSpeed(confirmed)
      }
      if (mounted) timer = setTimeout(() => void refresh(), 2_000)
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [open])

  const custom = draft ?? (speed?.speed === 'customized' ? speed : null)
  const label = TRACKING_MODE_CHOICES.find((choice) => choice.value === mode)?.label ??
    (mode?.startsWith('animal') ? 'Animal' : mode?.startsWith('object') ? 'Object' : mode === undefined ? 'Checking' : 'Unavailable')

  async function updateSpeed(next: TrackingSpeed) {
    speedRevision.current++
    writingSpeed.current = true
    setBusy(true)
    setError('')
    try {
      const verified = await control<TrackingSpeed | null>('tracking-speed', { trackingSpeed: next })
      setSpeed(verified)
    } catch (failure) {
      setSpeed(null)
      setError((failure as Error).message)
    } finally {
      setDraft(null)
      writingSpeed.current = false
      setBusy(false)
    }
  }

  async function updateMode(next: TrackingMode) {
    setBusy(true)
    setError('')
    try {
      confirmMode(await control<CameraTrackingMode>('tracking-mode', { mode: next }))
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button type="button" className="dock-tracking-status" aria-label={`Tracking settings, ${label}`}
      data-tracking={Boolean(mode && mode !== 'none')} aria-haspopup="dialog"
      onClick={() => { setSpeed(null); setDraft(null); setError(''); dialog.current?.showModal(); setOpen(true) }}>
      <Icon name="track" /><span>Auto tracking <strong>{label}</strong></span><Icon name="down" />
    </button>
    <DockDialog id="dock-tracking-mode" title="Tracking" dialog={dialog} onClose={() => setOpen(false)}>
      <div className="dock-image-controls" aria-busy={busy}>
        <fieldset disabled={busy}>
          <legend>Mode</legend>
          <div className="dock-keys dock-mode-options">
            {TRACKING_MODE_CHOICES.map(({ value, label: option }) => (
              <button key={value} type="button" className="dock-key dock-tracking-choice"
                aria-pressed={value === mode} onClick={() => void updateMode(value)}>{option}</button>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={busy || !speed}>
          <legend>Speed</legend>
          <label className="dock-image-field">Tracking speed
            <select value={draft?.speed ?? speed?.speed ?? ''} onChange={(event) => {
              const next = TRACKING_SPEED_CHOICES.find(({ value }) => value === event.target.value)?.value
              if (next === 'customized') setDraft({ speed: next, horizontalSpeed: 0, verticalSpeed: 0 })
              else if (next) void updateSpeed({ speed: next })
            }}>
              <option value="" disabled>Unavailable</option>
              {TRACKING_SPEED_CHOICES.map(({ value, label: option }) => <option key={value} value={value}>{option}</option>)}
            </select>
          </label>
          {custom && <>
            <TrackingAxis label="Pan speed" value={custom.horizontalSpeed} onChange={(horizontalSpeed) => setDraft({ ...custom, horizontalSpeed })} />
            <TrackingAxis label="Tilt speed" value={custom.verticalSpeed} onChange={(verticalSpeed) => setDraft({ ...custom, verticalSpeed })} />
            <button type="button" className="dock-key" onClick={() => void updateSpeed(custom)}>Apply speed</button>
          </>}
        </fieldset>
        {busy && <p role="status">Checking Tail 2…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </DockDialog>
  </>
}

function TrackingAxis({ label, value, onChange }: { label: string; value: number; onChange: (next: number) => void }) {
  return <label className="dock-image-field">{label}
    <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {Array.from({ length: 11 }, (_, speed) => <option key={speed} value={speed}>{speed || 'Auto'}</option>)}
    </select>
  </label>
}

function TrackingZoomMenu({ observedZoom, flash }: { observedZoom: TrackingZoom | null | undefined; flash: number }) {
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
      <button className="dock-zoom-menu" type="button" aria-haspopup="dialog" disabled={busy}
        onClick={() => { dialog.current?.showModal(); void refresh() }}>
        <span>Auto Zoom{selected && <strong key={flash} className={flash ? 'dock-zoom-confirmed' : undefined}>{selected}</strong>}</span>
        <Icon name="down" />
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

function XboxControllerGuide({ pair }: { pair: boolean }) {
  return (
    <div className="obs-controller-guide">
      <div className="obs-controller-diagram" aria-hidden="true">
        <span className="obs-controller-body" />
        <kbd className="obs-stick obs-left-stick">L</kbd>
        <kbd className="obs-stick obs-right-stick">R</kbd>
        <kbd className="obs-menu-button">≡</kbd>
        {presets.map((button) => <kbd key={button} className="obs-face-button" data-button={button}>{button}</kbd>)}
      </div>
      {pair ? <dl>
        <dt>Left stick / Right stick</dt><dd>Pan and tilt camera 1 / camera 2. Invert Y reverses both tilts.</dd>
        <dt>LT / RT</dt><dd>Zoom in camera 1 / camera 2.</dd>
        <dt>LB / RB</dt><dd>Zoom out camera 1 / camera 2.</dd>
        <dt>D-pad</dt><dd>Camera 1 presets: Down 1, Right 2, Left 3, Up 4. Hold for 2 seconds to save.</dd>
        <dt>A / B / X / Y</dt><dd>Camera 2 presets 1–4. Hold for 2 seconds to save.</dd>
        <dt>Menu / Start</dt><dd>Toggle Auto tracking on camera 1. Camera 2 never tracks.</dd>
        <dt>View / Back</dt><dd>Stage screen: animation or live camera.</dd>
      </dl> : <dl>
        <dt>Left stick</dt><dd>Pan and tilt. Invert Y reverses tilt.</dd>
        <dt>Right stick</dt><dd>Pan left or right. Push up to zoom in and down to zoom out.</dd>
        <dt>Menu / Start</dt><dd>Toggle Auto tracking on camera 1.</dd>
        <dt>LB / RB</dt><dd>Step Auto Zoom tighter or wider.</dd>
        <dt>Presets</dt><dd>Tap A, B, X or Y to recall presets 1–4. Hold for 2 seconds to save the current framing.</dd>
        <dt>D-pad Left / Up / Right</dt><dd>Control camera 1, 2 or 3.</dd>
        <dt>D-pad Down</dt><dd>Put that camera on the stage screen and in the recording.</dd>
        <dt>View / Back</dt><dd>Stage screen: animation or live camera.</dd>
      </dl>}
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

function MovementSpeeds({ pair }: { pair: boolean }) {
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
        <Icon name="sliders" />Speeds
      </button>
      <DockDialog id="dock-movement" title="Movement speeds" dialog={dialog}>
        <p>{pair ? 'Used for both cameras. Each stick pans and tilts its own camera and the triggers zoom.'
          : 'Both sticks pan. The left stick tilts and the right stick zooms.'}</p>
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

function ObsPlugin() {
  const capture = useStationCapture(client)
  const cameras = useCameras()
  const eventMonitor = useDockEvent()
  const { status, statusError, writing, notice: captureNotice } = capture
  const [notice, setNotice] = useState('')
  const [settingsNotice, setSettingsNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [inverted, setInverted] = useState<boolean | null>(null)
  const [savingInvert, setSavingInvert] = useState(false)
  const [activeTab, setActiveTab] = useState<(typeof dockTabs)[number]>('camera')
  const [showAlerts, setShowAlerts] = useState(0)
  const [morePresets, setMorePresets] = useState(false)
  const showFrame = useRef<HTMLIFrameElement>(null)
  const cameraTab = useRef<HTMLButtonElement>(null)
  const showTab = useRef<HTMLButtonElement>(null)
  const eventTab = useRef<HTMLButtonElement>(null)
  const settingsDialog = useRef<HTMLDialogElement>(null)
  const imageDialog = useRef<HTMLDialogElement>(null)
  const [imageOpen, setImageOpen] = useState(false)
  const guideDialog = useRef<HTMLDialogElement>(null)
  const { status: tracking, flash: zoomFlash, confirmMode } = useTrackingStatus()
  const presetHold = useDockPresets()
  const presetStatus = presetHold.feedback

  useEffect(() => {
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
    const index = dockTabs.indexOf(activeTab)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? dockTabs.length - 1
      : (index + (event.key === 'ArrowLeft' ? dockTabs.length - 1 : 1)) % dockTabs.length
    setActiveTab(dockTabs[next])
    const tabs = [cameraTab, showTab, eventTab]
    tabs[next].current?.focus()
  }

  function presetButton(preset: number, button?: typeof presets[number]) {
    const phase = presetStatus?.preset === preset &&
      (!presetStatus.camera || presetStatus.camera === cameras.list?.selected) ? presetStatus.phase : undefined
    return (
      <button key={preset} type="button" className="dock-key" disabled={busy}
        aria-label={`Preset ${preset}${button ? ', gamepad ' + button : ''}. Tap to recall, hold two seconds to save.`}
        title="Tap to recall. Hold 2 seconds to save."
        data-preset={preset} data-phase={phase}
        onPointerDown={(event) => {
          if (event.button !== 0 || presetHold.activePress.current) return
          event.currentTarget.setPointerCapture(event.pointerId)
          presetHold.start(preset, event.pointerId)
        }}
        onPointerMove={(event) => {
          if (presetHold.activePress.current?.input !== event.pointerId) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom) {
            presetHold.finish('cancel', event.pointerId)
          }
        }}
        onPointerUp={(event) => presetHold.finish('recall', event.pointerId)}
        onPointerCancel={(event) => presetHold.finish('cancel', event.pointerId)}
        onLostPointerCapture={(event) => presetHold.finish('cancel', event.pointerId)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          if (!event.repeat) presetHold.start(preset, event.key)
        }}
        onKeyUp={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          presetHold.finish('recall', event.key)
        }}
        onBlur={() => {
          const press = presetHold.activePress.current
          if (press?.preset === preset) presetHold.finish('cancel')
        }}
        onClick={(event) => {
          if (event.detail === 0) void presetHold.gesture(preset, 'recall')
        }}>
        <span>{preset}</span>
        {button && <kbd data-button={button} aria-hidden="true">{button}</kbd>}
      </button>
    )
  }

  return (
    <main className="obs-dock" aria-label="BroadcastBuddy">
      <header className="dock-header">
        <TrackingModeMenu mode={tracking?.mode} confirmMode={confirmMode} />
        <TrackingZoomMenu observedZoom={tracking?.zoom} flash={zoomFlash} />
        <button type="button" className="dock-icon" aria-label="Camera and capture settings" aria-haspopup="dialog"
          onClick={() => settingsDialog.current?.showModal()}><Icon name="gear" /></button>
      </header>
      <DockScreen request={requestScreen} />
      <div className="dock-tabs" role="tablist" aria-label="BroadcastBuddy" onKeyDown={moveTabs}>
        <button type="button" id="camera-tab" ref={cameraTab} role="tab" aria-selected={activeTab === 'camera'}
          aria-controls="camera-panel" tabIndex={activeTab === 'camera' ? 0 : -1} onClick={() => setActiveTab('camera')}>
          <Icon name="camera" />Camera
        </button>
        <button type="button" id="show-tab" ref={showTab} role="tab" aria-selected={activeTab === 'show'}
          aria-controls="show-panel" tabIndex={activeTab === 'show' ? 0 : -1} onClick={() => setActiveTab('show')}>
          <Icon name="sliders" />Show
          {showAlerts > 0 && <span className="dock-alert" aria-label={showAlerts === 1 ? '1 alert' : showAlerts + ' alerts'}>{showAlerts}</span>}
        </button>
        <button type="button" id="event-tab" ref={eventTab} role="tab" aria-selected={activeTab === 'event'}
          aria-controls="event-panel" tabIndex={activeTab === 'event' ? 0 : -1} onClick={() => setActiveTab('event')}>Event</button>
      </div>
      <CaptureSummary status={status} error={statusError} />
      <BroadcastAlerts monitor={eventMonitor} openChat={() => {
        setActiveTab('event')
        requestAnimationFrame(() => document.getElementById('dock-viewer-chat')?.focus())
      }} />
      <DockCameraAudio readPeak={readCameraPeak} requestVolume={requestCameraVolume} />
      <div id="show-panel" className="dock-show-panel" role="tabpanel" aria-labelledby="show-tab" hidden={activeTab !== 'show'}>
        <iframe ref={showFrame} src="/show-controls" title="BroadcastBuddy show controls" />
      </div>
      <div id="event-panel" role="tabpanel" aria-labelledby="event-tab" hidden={activeTab !== 'event'}>
        <DockStreamPreset active={activeTab === 'event'}
          outputActive={Boolean(eventMonitor.current?.obs?.streaming || status?.recording)} request={requestStreamPreset} />
        <EventPanel monitor={eventMonitor} />
      </div>
      <div id="camera-panel" role="tabpanel" aria-labelledby="camera-tab" hidden={activeTab !== 'camera'}>
        <section className="dock-section" aria-label="Camera controls">
          <CameraSelect cameras={cameras} />
          <CameraFeeds cameras={cameras} />
          <div className="dock-buttons dock-camera-actions">
            <button type="button" className="dock-key" disabled={busy}
              onClick={() => void act(() => control('camera-home'), 'Home requested.')}><Icon name="home" />Home</button>
            <button type="button" className="dock-key" disabled={busy}
              onClick={() => void act(() => control('tracking-on'), 'Auto tracking is on.')}><Icon name="track" />Track</button>
            <button type="button" className="dock-key" disabled={busy}
              onClick={() => void act(() => control('tracking-off'), 'Auto tracking is off.')}><Icon name="stop" />Stop tracking</button>
            <button type="button" className="dock-key" aria-haspopup="dialog" onClick={() => {
              setImageOpen(true)
              imageDialog.current?.showModal()
            }}><Icon name="sliders" />Image</button>
          </div>
          <DockExposureSlider active={activeTab === 'camera' && !imageOpen} request={requestExposure} />
          <div className="dock-row dock-presets-heading">
            <h2>Presets</h2>
            <button type="button" className="dock-text" aria-expanded={morePresets} aria-controls="more-presets"
              aria-label="Presets 5 to 8" onClick={() => setMorePresets((value) => !value)}>5–8 <Icon name="down" /></button>
          </div>
          <div className="dock-keys">{presets.map((button, index) => presetButton(index + 1, button))}</div>
          <div className="dock-keys" id="more-presets" hidden={!morePresets}>{[5, 6, 7, 8].map((preset) => presetButton(preset))}</div>
          <p className="dock-notice" role="status">{notice}</p>
          <p className="dock-notice dock-preset-notice" data-phase={presetStatus?.phase} role="status">
            {presetHold.error || (presetStatus?.phase === 'saved' ? `${presetStatus.camera ? `Camera ${presetStatus.camera} preset` : 'Preset'} ${presetStatus.preset} saved.`
              : presetStatus?.phase === 'failed' ? `The Tail 2 did not confirm preset ${presetStatus.preset}.`
                : presetStatus?.phase === 'saving' ? `Saving preset ${presetStatus.preset}…` : '')}
          </p>
        </section>
        <section className="dock-section" aria-label="Gamepad">
          <GamepadCameras cameras={cameras} />
          <div className="dock-row dock-gamepad">
            <MovementSpeeds pair={cameras.pair} />
            <label className="dock-switch">
              Invert Y
              <input type="checkbox" role="switch" aria-label="Invert Y (stick tilt)" checked={inverted ?? false}
                disabled={inverted === null || savingInvert} onChange={(event) => void saveInvert(event.target.checked)} />
              <span aria-hidden="true" />
            </label>
            <button type="button" className="dock-text" aria-label="Controller guide" aria-haspopup="dialog"
              onClick={() => guideDialog.current?.showModal()}><Icon name="book" />Guide</button>
          </div>
        </section>
      </div>

      <DockDialog id="dock-controller-guide" title="Controller guide" dialog={guideDialog}>
        <XboxControllerGuide pair={cameras.pair} />
      </DockDialog>
      <DockDialog id="dock-camera-image" title="Image" dialog={imageDialog} onClose={() => setImageOpen(false)}>
        {imageOpen && <DockImageControls request={requestCameraImage} />}
      </DockDialog>
      <DockDialog id="dock-camera-settings" title="Camera & capture" dialog={settingsDialog}>
        <CameraHostFields notify={setSettingsNotice} />
        <div className="dock-settings-form">
          <button type="button" className="dock-key" disabled={busy} onClick={() => void act(
            () => control('obs-source'), 'Camera source available in the OBS program scene.', setSettingsNotice
          )}>Add camera to OBS scene</button>
          <button type="button" className="dock-key" disabled={busy}
            onClick={() => void act(() => control('open-companion'), '', setSettingsNotice)}>More BroadcastBuddy controls</button>
        </div>
        {writing && <p className="dock-empty">Capture settings unlock after recording and flip book processing finish.</p>}
        <div className="station-capture dock-settings-capture">
          <StationCaptureSettingsFields client={client} capture={capture} />
        </div>
        <p className="dock-notice" role="status">{settingsNotice}</p>
        <p className="dock-notice" role="status">{captureNotice}</p>
      </DockDialog>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<ObsPlugin />)
