import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { PhotoCaptureIndicator } from '../shared/stationCapture'
import type { StationCaptureClient } from '../shared/obsPlugin'
import { photoCaptureLabel, StationCapturePanel } from './components/StationCapturePanel'
import './styles/global.css'
import './styles/settings.css'

const launchKey = location.hash.slice(1)
if (/^[a-f0-9]{64}$/.test(launchKey)) sessionStorage.setItem('broadcastbuddy-dock-key', launchKey)
const key = sessionStorage.getItem('broadcastbuddy-dock-key') ?? ''
history.replaceState(null, '', location.pathname)

async function control<T>(action: string, params: object = {}): Promise<T> {
  const response = await fetch(`/control/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(params),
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

const presetButtons = ['A', 'B', 'X', 'Y'] as const

function XboxControllerGuide() {
  return <details className="obs-controller-guide">
    <summary>Xbox controls · Single camera</summary>
    <div className="obs-controller-diagram" aria-hidden="true">
      <span className="obs-controller-body" />
      <kbd className="obs-stick obs-left-stick">L</kbd>
      <kbd className="obs-stick obs-right-stick">R</kbd>
      <kbd className="obs-menu-button">≡</kbd>
      {presetButtons.map((button) =>
        <kbd key={button} className="obs-face-button" data-button={button}>{button}</kbd>)}
    </div>
    <dl>
      <dt>Left stick</dt><dd>Pan and tilt</dd>
      <dt>Right stick</dt><dd>Left/right pan. Up zooms in. Down zooms out.</dd>
      <dt>Menu (Start)</dt><dd>Toggle Auto tracking</dd>
      <dt>Recall presets</dt>
      <dd>
        <ul className="obs-controller-presets">
          {presetButtons.map((button, index) =>
            <li key={button}><kbd data-button={button}>{button}</kbd> {index + 1}</li>)}
        </ul>
      </dd>
    </dl>
    <p className="obs-controller-tip">On a Logitech F310, turn Mode off if the left stick acts like the D-pad.</p>
  </details>
}

function ObsPlugin() {
  const [capture, setCapture] = useState<PhotoCaptureIndicator | null>(null)
  const [host, setHost] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [inverted, setInverted] = useState<boolean | null>(null)
  const [savingInvert, setSavingInvert] = useState(false)
  const [showControls, setShowControls] = useState(false)
  const [showAlerts, setShowAlerts] = useState(0)
  const showFrame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    void control<string>('camera-host').then(setHost, (error: Error) => setNotice(error.message))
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

  async function act(action: string, params?: object, message = ''): Promise<void> {
    setBusy(true)
    setNotice('')
    try { await control(action, params); setNotice(message) }
    catch (error) { setNotice((error as Error).message) }
    finally { setBusy(false) }
  }

  async function saveInvert(next: boolean): Promise<void> {
    setSavingInvert(true)
    setNotice('')
    try { setInverted(await control<boolean>('camera-invert-y', { inverted: next })) }
    catch (error) { setNotice((error as Error).message) }
    finally { setSavingInvert(false) }
  }

  return <main className="settings-body obs-plugin-dock">
    <header className="obs-plugin-header">
      <h1>BroadcastBuddy</h1>
      <p role="status" data-capture={capture}>{capture ? photoCaptureLabel[capture] : 'Connecting…'}</p>
      <div className="obs-dock-views" role="group" aria-label="Dock views">
        <button className="btn btn-ghost btn-sm" aria-pressed={!showControls}
          onClick={() => setShowControls(false)}>Camera &amp; photos</button>
        <button className="btn btn-ghost btn-sm" aria-pressed={showControls}
          onClick={() => setShowControls(true)}>
          Show controls{showAlerts > 0 && <span className="obs-dock-alert"> · {showAlerts} {showAlerts === 1 ? 'alert' : 'alerts'}</span>}
        </button>
      </div>
    </header>
    <iframe ref={showFrame} className="obs-show-controls" src="/show-controls" title="BroadcastBuddy show controls" hidden={!showControls} />
    <div className="obs-camera-controls" hidden={showControls}>
      <section className="settings-group station-capture">
        <label className="settings-field">
          PTZ camera host
          <input value={host} onChange={(event) => setHost(event.target.value)} placeholder="192.168.88.10" />
        </label>
        <div className="station-player-controls">
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void act('camera-host', { host }, 'Camera host saved.')}>Save camera host</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void act('camera-home')}>Home</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void act('tracking-on')}>Track</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void act('tracking-off')}>Stop tracking</button>
        </div>
        <div className="station-player-controls">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((preset) =>
            <button key={preset} className="btn btn-ghost btn-sm" disabled={busy}
              aria-label={`Recall preset ${preset}`} onClick={() => void act('camera-preset', { preset })}>{preset}</button>)}
        </div>
        <label className="checkbox-row">
          <input type="checkbox" checked={inverted ?? false} disabled={inverted === null || savingInvert}
            onChange={(event) => void saveInvert(event.target.checked)} />
          Invert Y (left-stick tilt)
        </label>
        <XboxControllerGuide />
        <div className="station-player-controls">
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void act('obs-source', {}, 'Camera source available in the OBS program scene.')}>Add camera to OBS scene</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void act('open-companion')}>More BroadcastBuddy controls</button>
        </div>
        {notice && <p role="status">{notice}</p>}
      </section>
      <StationCapturePanel client={client} onCaptureStatus={setCapture} browseUrl={(id) => `/media/${encodeURIComponent(id)}?key=${key}`} />
    </div>
  </main>
}

createRoot(document.getElementById('root')!).render(<ObsPlugin />)
