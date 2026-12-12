import { useEffect, useRef, useState } from 'react'
import type { StationCaptureClient } from '../../shared/obsPlugin'
import { BROWSE_FPS, DEFAULT_STATION_CAPTURE, type FlipBook, type StationCaptureStatus } from '../../shared/stationCapture'

export const photoCaptureLabel = {
  off: 'Photo capture off',
  waiting: 'Waiting for 4K camera writes…',
  armed: '4K photo capture ready',
  saving: '4K photos saving',
  processing: 'Building flip book…',
  'low-storage': '4K photo capture paused. Low disk space.',
  interrupted: '4K photo writes interrupted',
}

export function FlipBookPlayer({ book, client, browseUrl }: { book: FlipBook; client: StationCaptureClient; browseUrl: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const seekTarget = useRef<number | null>(null)
  const [frame, setFrame] = useState(0)
  const [presented, setPresented] = useState(-1)
  const [loaded, setLoaded] = useState(false)
  const [seeking, setSeeking] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const lastFrame = (book.frames ?? 1) - 1

  useEffect(() => {
    const player = video.current
    if (!player) return
    let callback: number
    const readFrame: VideoFrameRequestCallback = (_now, { mediaTime }) => {
      const index = Math.max(0, Math.min(lastFrame, Math.round(mediaTime * BROWSE_FPS)))
      setPresented(index)
      if (seekTarget.current === index) seekTarget.current = null
      if (seekTarget.current === null) setFrame(index)
      callback = player.requestVideoFrameCallback(readFrame)
    }
    callback = player.requestVideoFrameCallback(readFrame)
    return () => player.cancelVideoFrameCallback(callback)
  }, [lastFrame])

  function seek(index: number): void {
    if (!loaded || !video.current) return
    const target = Math.max(0, Math.min(lastFrame, index))
    seekTarget.current = target
    video.current.pause()
    setFrame(target)
    setNotice('')
    const time = (target + 0.5) / BROWSE_FPS
    if (Math.abs(video.current.currentTime - time) >= 0.001) {
      setSeeking(true)
      video.current.currentTime = time
    } else {
      seekTarget.current = null
    }
  }

  async function save(): Promise<void> {
    setSaving(true)
    setNotice('')
    try {
      if (await client.stationSavePhoto(book.id, frame)) setNotice('4K photo saved.')
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="station-player">
      <video
        ref={video}
        src={browseUrl}
        preload="auto"
        muted
        playsInline
        onLoadedData={() => setLoaded(true)}
        onError={() => { setLoaded(false); setNotice('Could not open the browse video.') }}
        onPlay={() => { seekTarget.current = null; setPlaying(true); setNotice('') }}
        onPause={() => {
          setPlaying(false)
          if (seekTarget.current === null && presented >= 0) setFrame(presented)
        }}
        onEnded={() => setPlaying(false)}
        onSeeked={() => setSeeking(false)}
        aria-label="Flip-book preview"
      />
      <input aria-label="Scrub frames" type="range" min={0} max={lastFrame} value={frame} disabled={!loaded}
        onChange={(event) => seek(Number(event.target.value))} />
      <div className="station-player-controls">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!loaded} onClick={() => {
          if (playing) video.current?.pause()
          else void video.current?.play().catch(() => setNotice('Could not play the browse video.'))
        }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!loaded || frame === 0}
          onClick={() => seek(frame - 1)} aria-label="Previous frame">−1</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!loaded || frame === lastFrame}
          onClick={() => seek(frame + 1)} aria-label="Next frame">+1</button>
        <output>Frame {frame + 1} / {lastFrame + 1}</output>
        <button type="button" className="btn btn-primary btn-sm station-save-photo"
          disabled={!loaded || playing || seeking || saving || presented !== frame} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save 4K photo'}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}

export type StationCaptureSettingsClient = Pick<StationCaptureClient, 'stationStatus' | 'stationConfigure' | 'stationChooseFolder'>

export function useStationCapture(client: Pick<StationCaptureSettingsClient, 'stationStatus'>) {
  const [config, setConfig] = useState(DEFAULT_STATION_CAPTURE)
  const [status, setStatus] = useState<StationCaptureStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const writing = Boolean(status?.recording || status?.books.some((book) => book.state === 'processing'))

  useEffect(() => {
    let mounted = true
    let loadedConfig = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh(): Promise<void> {
      try {
        const result = await client.stationStatus()
        if (!mounted) return
        setStatus(result.status)
        setStatusError('')
        if (!loadedConfig && result.config) {
          setConfig({ ...DEFAULT_STATION_CAPTURE, ...result.config })
          loadedConfig = true
        }
      } catch (error) {
        if (mounted) setStatusError((error as Error).message)
      } finally {
        if (mounted) timer = setTimeout(() => void refresh(), 1500)
      }
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [client])

  async function act(action: () => Promise<unknown>, success = ''): Promise<void> {
    setBusy(true)
    setNotice('')
    try {
      await action()
      setNotice(success)
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return { config, setConfig, status, statusError, busy, writing, notice, act }
}

export function StationCaptureSettingsFields({ client, capture }: {
  client: StationCaptureSettingsClient
  capture: ReturnType<typeof useStationCapture>
}) {
  const { config, setConfig, status, statusError, busy, writing, act } = capture
  return (
    <fieldset disabled={busy || writing || !status || Boolean(statusError)}>
      <label className="checkbox-row">
        <input type="checkbox" checked={config.enabled}
          onChange={(event) => setConfig({ ...config, enabled: event.target.checked })} />
        Enable 4K60 capture and OBS feed
      </label>
      <label className="settings-field">
        Camera RTSP URL
        <input type="password" autoComplete="off" value={config.rtspUrl}
          onChange={(event) => setConfig({ ...config, rtspUrl: event.target.value })} />
      </label>
      <label className="settings-field">
        OBS feed port
        <input type="number" min={1024} max={65535} value={config.udpPort}
          onChange={(event) => setConfig({ ...config, udpPort: Number(event.target.value) })} />
      </label>
      <div className="station-folder">
        <label className="settings-field">
          Capture folder
          <input readOnly value={config.folder} />
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void act(async () => {
          const folder = await client.stationChooseFolder()
          if (folder) setConfig((current) => ({ ...current, folder }))
        })}>Choose folder</button>
      </div>
      <button type="button" className="btn btn-primary btn-sm"
        onClick={() => void act(() => client.stationConfigure(config), 'Capture settings saved.')}>Apply capture settings</button>
    </fieldset>
  )
}

export function StationCapturePanel({
  client = window.api,
  browseUrl = (id: string) => `bb-flipbook://browse/${id}`,
}: { client?: StationCaptureClient; browseUrl?: (id: string) => string } = {}) {
  const capture = useStationCapture(client)
  const { config, status, statusError, busy, notice, act } = capture
  const [selection, setSelection] = useState('')
  const selected = status?.books.find(({ id }) => id === selection) ?? status?.books[0]

  return (
    <section className="settings-group station-capture">
      <h3 className="settings-group-title">Tail 2 capture &amp; flip books</h3>
      <StationCaptureSettingsFields client={client} capture={capture} />
      <p role="status">{statusError || (status ? photoCaptureLabel[status.photoCapture] : 'Reading capture status…')}</p>
      {status?.feedNotice && <p role="status">{status.feedNotice}</p>}
      <p>Add an OBS Media Source for <code>udp://127.0.0.1:{config.udpPort}</code> with input format <code>mpegts</code>.
        Start and stop the show recording in OBS or BroadcastBuddy. The OBS dock shows when 4K is saving.
        Build a flipbook from the saved 4K original after the recording ends. Use OBS for show audio.
        Allow up to about 115 GB per recorded hour for camera segments and assembled flip books.</p>
      {notice && <p role="status">{notice}</p>}
      <div className="station-books">
        <h4>Flip books</h4>
        {status?.directory && <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
          onClick={() => void act(() => client.stationOpenFolder())}>Open capture folder</button>}
      </div>
      {selected && status ? (
        <>
          <label className="settings-field">
            OBS recording
            <select value={selected.id} onChange={(event) => setSelection(event.target.value)}>
              {status.books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.obsRecording.split(/[/\\]/).pop() || 'OBS recording'} · {new Date(book.startedAt).toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          {selected.state === 'ready' && <FlipBookPlayer key={selected.id} book={selected} client={client} browseUrl={browseUrl(selected.id)} />}
          {selected.captureNotice && <p role="status">{selected.captureNotice}</p>}
          {selected.state === 'processing' && <p role="status">Preparing the 60 fps browse copy…</p>}
          {selected.state === 'deferred' && <div>
            <p>Saved for later.</p>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || status.recording}
              onClick={() => void act(() => client.stationRetry(selected.id))}>Build flipbook</button>
          </div>}
          {selected.state === 'failed' && <div>
            <p role="status">{selected.error}</p>
            {selected.retryable !== false && <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => void act(() => client.stationRetry(selected.id))}>Retry flip book</button>}
          </div>}
        </>
      ) : <p>Finished OBS recordings will appear here.</p>}
    </section>
  )
}
