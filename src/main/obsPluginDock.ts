import express from 'express'
import { BrowserWindow } from 'electron'
import type { Server } from 'http'
import { randomUUID, timingSafeEqual } from 'crypto'
import { mkdir } from 'fs/promises'
import { join } from 'path'
import { Readable } from 'stream'
import { createConnection } from 'net'
import { pipeline } from 'stream/promises'
import { setTimeout as delay } from 'timers/promises'
import { DEFAULT_STATION_CAPTURE, type StationCaptureSettings } from '../shared/stationCapture'
import { IPC } from '../shared/types'
import { defaultXboxMotionSpeeds, isXboxMotionSpeeds } from '../shared/xboxMotion'
import { createLogger } from './logger'
import { getStationCaptureStatus, configureStationCapture, refreshStationPreview, retryBook, saveFrame, type StationFeedRoute } from './services/stationCapture'
import { PACED_SOURCE_KIND } from './services/stationMedia'
import { cameraTrackingMode, cameraTrackingSpeed, cameraTrackingState, cameraTrackingZoom, goHomeViaCamera, readTail2Battery, recallCameraPreset, resetCameraConnection, discoverCamera, getActiveCameraId, setActiveCamera } from './services/cameraDirector'
import { isTrackingMode, isTrackingSpeed, isTrackingZoom, STREAM_PRESETS, type StreamPresetStatus } from '../shared/obsPlugin'
import { chooseCaptureFolder, openCaptureFolder, serveBrowseCopy } from './stationCaptureIpc'
import * as obs from './services/obsConnection'
import * as settings from './services/settings'
import { buildDockHTML } from './services/dockPage'
import { cancelDockPresetHold, dockPresetGesture, getDockPresetFeedback } from './services/dockPresets'
import { dockAudienceEvent, openDockAudienceWatch, readDockAudience } from './services/dockAudience'
import { cameraExposureCompensation, cameraImage } from './services/tail2Image'
import { dockCameraPeak, dockCameraVolume } from './services/dockAudio'
import { requestObsDockNative } from './services/obsDockNative'
import { changeScreen, screenStatus } from './services/screenShow'
import { CAMERA_IDS, isScreenChange, type CameraId } from '../shared/screenShow'
import { cameraFeedStatus, startIsoCameras, stopIsoCameras } from './services/isoCameras'

const log = createLogger('obsPluginDock')
const cameraHostKeys = { 1: 'cameraHost', 2: 'cameraHost2', 3: 'cameraHost3' } as const

function cameraList() {
  return {
    pair: settings.get('xboxTwoCameras') !== false,
    selected: getActiveCameraId(),
    cameras: CAMERA_IDS.map((id) => ({ id, host: (settings.get(cameraHostKeys[id]) ?? '').trim(), ...cameraFeedStatus(id) })),
  }
}

function sendToWindows(channel: string, value: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, value)
  }
}
const inputName = 'BroadcastBuddy Tail 2'
const pacedInputName = 'BroadcastBuddy Paced Tail 2'
type ObsInput = { inputName: string; inputKind: string }
type MediaSettings = { input?: string; is_local_file?: boolean; close_when_inactive?: boolean; restart_on_activate?: boolean }
let server: Server | null = null
let currentSession: ObsPluginSession | undefined
let openCompanion: () => void

const pipePrefix = '\\\\.\\pipe\\BroadcastBuddyObs-'
const controlPipePrefix = '\\\\.\\pipe\\BroadcastBuddyObsControl-'

export interface ObsPluginSession {
  key: string
  pipe: string
  parent: number
  obsPort: number
  password?: string
  controlPipe?: string
}

async function streamPreset(mode: unknown, profileRevision: unknown): Promise<StreamPresetStatus> {
  if (mode !== undefined && !STREAM_PRESETS.some((preset) => preset.id === mode)) throw new Error('Choose Full or Slim.')
  if (mode !== undefined && !Number.isSafeInteger(profileRevision)) throw new Error('Read the OBS profile before choosing a mode.')
  const session = currentSession
  if (!session?.controlPipe) throw new Error('Stream modes require the updated BroadcastBuddy OBS plugin.')
  const result = await requestObsDockNative(session.controlPipe, { action: 'stream-preset', mode, profileRevision })
    .catch(() => { throw new Error('Could not reach OBS stream controls.') }) as Partial<StreamPresetStatus> & { ok?: boolean; error?: string }
  if (!result?.ok) throw new Error(result?.error || 'OBS did not confirm the stream mode.')
  if (currentSession !== session || (result.mode !== 'full' && result.mode !== 'slim' && result.mode !== 'custom') ||
      typeof result.resolution !== 'string' || !/^\d+x\d+$/.test(result.resolution) || typeof result.bitrate !== 'number' ||
      !Number.isSafeInteger(result.bitrate) || result.bitrate <= 0 || typeof result.locked !== 'boolean' ||
      typeof result.profileRevision !== 'number' || !Number.isSafeInteger(result.profileRevision)) {
    throw new Error('OBS did not confirm the stream mode.')
  }
  return { mode: result.mode, resolution: result.resolution, bitrate: result.bitrate, locked: result.locked,
    profileRevision: result.profileRevision }
}

export function obsPluginSession(args: readonly string[]): ObsPluginSession | undefined {
  const value = (name: string) => args.find((argument) => argument.startsWith(name))?.slice(name.length)
  const key = value('--obs-plugin-key=')
  const pipe = value('--obs-plugin-pipe=')
  const parent = Number(value('--obs-plugin-parent='))
  const obsPort = Number(value('--obs-plugin-ws-port='))
  const password = value('--obs-plugin-ws-password=')
  const controlPipe = value('--obs-plugin-control-pipe=')
  if (!key || !/^[a-f0-9]{64}$/.test(key) || !pipe?.startsWith(pipePrefix) ||
      !/^[a-f0-9]{64}$/.test(pipe.slice(pipePrefix.length)) || !Number.isSafeInteger(parent) || parent < 1 ||
      !Number.isSafeInteger(obsPort) || obsPort < 0 || obsPort > 65535) return undefined
  return { key, pipe, parent, obsPort, password: password && /^(?:[a-f0-9]{2}){1,1024}$/.test(password)
    ? Buffer.from(password, 'hex').toString('utf8') : undefined,
  controlPipe: controlPipe?.startsWith(controlPipePrefix) && /^[a-f0-9]{64}$/.test(controlPipe.slice(controlPipePrefix.length))
    ? controlPipe : undefined }
}

function announceDock(session: ObsPluginSession, port: number, attempt = 0): void {
  if (currentSession !== session) return
  const pipe = createConnection(session.pipe)
  pipe.once('connect', () => pipe.write(`${session.key}:${port}`))
  pipe.setTimeout(20_000, () => pipe.destroy())
  pipe.once('error', () => {
    pipe.destroy()
    if (attempt < 10) setTimeout(() => announceDock(session, port, attempt + 1), 500).unref()
  })
}

function rtspInputAddress(input: unknown): string | undefined {
  if (typeof input !== 'string') return
  try {
    const url = new URL(input)
    if (url.protocol === 'rtsp:') return `${url.hostname.toLowerCase()}:${url.port || '554'}${url.pathname}`
  } catch { /* OBS may have an empty or non-URL input. */ }
}

export async function resolveObsCameraRoute(config: StationCaptureSettings, obsPort: number): Promise<StationFeedRoute> {
  if (!obs.isConnectedTo('127.0.0.1', obsPort)) return { notice: 'Waiting for OBS before opening the Tail 2 feed.' }
  const address = rtspInputAddress(config.rtspUrl)
  const { inputs } = await obs.sendRequest('GetInputList') as { inputs: ObsInput[] }
  const sources = await Promise.all(inputs.filter(({ inputKind }) => inputKind === 'ffmpeg_source').map(async ({ inputName }) => {
    const { inputSettings } = await obs.sendRequest('GetInputSettings', { inputName }) as {
      inputSettings: MediaSettings
    }
    return { inputName, inputSettings }
  }))
  for (const { inputName, inputSettings } of sources) {
    if (!address || inputSettings.is_local_file || rtspInputAddress(inputSettings.input) !== address) continue
    const active = await obs.sendRequest('GetSourceActive', { sourceName: inputName }) as {
      videoActive: boolean; videoShowing: boolean
    }
    if (active.videoActive || active.videoShowing) {
      return { notice: `The direct camera source “${inputName}” is visible in OBS. Switch to BroadcastBuddy Tail 2.` }
    }
    if (!inputSettings.close_when_inactive || !inputSettings.restart_on_activate) {
      await obs.sendRequest('SetInputSettings', {
        inputName, inputSettings: { close_when_inactive: true, restart_on_activate: true }, overlay: true,
      })
    }
    const inactiveStates = new Set(['OBS_MEDIA_STATE_NONE', 'OBS_MEDIA_STATE_STOPPED', 'OBS_MEDIA_STATE_ENDED'])
    const readState = async () => (await obs.sendRequest('GetMediaInputStatus', { inputName }) as { mediaState: string }).mediaState
    if (inactiveStates.has(await readState())) continue
    const beforeStop = await obs.sendRequest('GetSourceActive', { sourceName: inputName }) as typeof active
    if (beforeStop.videoActive || beforeStop.videoShowing) {
      return { notice: `The direct camera source “${inputName}” is visible in OBS. Switch to BroadcastBuddy Tail 2.` }
    }
    await obs.sendRequest('TriggerMediaInputAction', { inputName, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP' })
    let stopped = false
    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(125)
      if (inactiveStates.has(await readState())) { stopped = true; break }
    }
    if (!stopped) return { notice: `Waiting for OBS to release the direct camera source “${inputName}”.` }
    log.info(`Stopped inactive duplicate Tail 2 source: ${inputName}`)
  }
  const paced = inputs.some(({ inputKind }) => inputKind === PACED_SOURCE_KIND)
  if (!paced) return { relay: 'udp' }
  const legacy = sources.some(({ inputSettings }) => !inputSettings.is_local_file &&
    inputSettings.input === `udp://127.0.0.1:${config.udpPort}`)
  return { relay: legacy ? 'both' : 'paced' }
}

async function addCameraSource(): Promise<void> {
  const capture = settings.get('stationCapture') ?? DEFAULT_STATION_CAPTURE
  if (!currentSession?.obsPort || !obs.isConnectedTo('127.0.0.1', currentSession.obsPort)) {
    throw new Error('Enable OBS WebSocket in this OBS instance and restart OBS.')
  }
  if (!capture.enabled) throw new Error('Apply and enable Tail 2 capture first.')
  const current = await obs.sendRequest('GetCurrentProgramScene') as { currentProgramSceneName?: string }
  if (!current?.currentProgramSceneName) throw new Error('Connect the companion to OBS WebSocket first.')
  const sceneName = current.currentProgramSceneName
  const inputSettings = {
    is_local_file: false,
    input: `udp://127.0.0.1:${capture.udpPort}`,
    input_format: 'mpegts',
    buffering_mb: 0,
    restart_on_activate: false,
  }
  const [scene, inventory] = await Promise.all([
    obs.sendRequest('GetSceneItemList', { sceneName }), obs.sendRequest('GetInputList'),
  ]) as [{ sceneItems: Array<{ sourceName: string }> }, { inputs: ObsInput[] }]
  const paced = inventory.inputs.find(({ inputKind }) => inputKind === PACED_SOURCE_KIND)
  if (scene.sceneItems.some(({ sourceName }) => sourceName === paced?.inputName)) return
  const legacyInScene = scene.sceneItems.some(({ sourceName }) => sourceName === inputName)
  if (paced && !legacyInScene) {
    await obs.sendRequest('CreateSceneItem', { sceneName, sourceName: paced.inputName, sceneItemEnabled: true })
    return
  }
  const { inputKinds } = await obs.sendRequest('GetInputKindList', { unversioned: true }) as { inputKinds: string[] }
  if (!legacyInScene && inputKinds.includes(PACED_SOURCE_KIND)) {
    const [recording, streaming] = await Promise.all([
      obs.sendRequest('GetRecordStatus'), obs.sendRequest('GetStreamStatus'),
    ]) as [{ outputActive?: boolean }, { outputActive?: boolean }]
    if (recording.outputActive !== false || streaming.outputActive !== false) {
      throw new Error('Stop OBS streaming and recording before adding the paced camera.')
    }
    await obs.sendRequest('CreateInput', {
      sceneName, inputName: pacedInputName, inputKind: PACED_SOURCE_KIND, inputSettings: {}, sceneItemEnabled: true,
    })
    refreshStationPreview()
    return
  }
  if (!inventory.inputs.some((input) => input.inputName === inputName)) {
    await obs.sendRequest('CreateInput', { sceneName, inputName, inputKind: 'ffmpeg_source', inputSettings, sceneItemEnabled: true })
    return
  }
  const existing = await obs.sendRequest('GetInputSettings', { inputName }) as { inputKind: string; inputSettings: { input?: string } }
  if (existing.inputKind !== 'ffmpeg_source' || existing.inputSettings.input !== inputSettings.input) {
    throw new Error('An OBS source with that name already exists. Edit its Media Source URL in OBS.')
  }
  if (!legacyInScene) await obs.sendRequest('CreateSceneItem', { sceneName, sourceName: inputName, sceneItemEnabled: true })
}

export function startObsPluginDock(session: ObsPluginSession, showCompanion: () => void): void {
  currentSession = session
  openCompanion = showCompanion
  startIsoCameras()
  sendToWindows(IPC.SETTINGS_CAMERA_HOSTS, null) // an already-open window must learn it is now under the dock
  if (server) {
    const address = server.address()
    if (address && typeof address !== 'string') announceDock(session, address.port)
    return
  }

  const dock = express()
  const renderer = join(__dirname, '../renderer')
  const valid = (candidate: unknown): boolean =>
    typeof candidate === 'string' && /^[a-f0-9]{64}$/.test(candidate) &&
    Boolean(currentSession && timingSafeEqual(Buffer.from(candidate), Buffer.from(currentSession.key)))

  dock.disable('x-powered-by')
  dock.use((req, res, next) => {
    const host = `127.0.0.1:${req.socket.localPort}`
    if (req.get('Host') !== host || (req.get('Origin') && req.get('Origin') !== `http://${host}`)) {
      res.sendStatus(403)
      return
    }
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    })
    next()
  })
  dock.get('/ready', (req, res) => { res.sendStatus(valid(req.get('Authorization')?.slice(7)) ? 200 : 401) })
  dock.get('/', (_req, res) => res.sendFile(join(renderer, 'obs-plugin.html')))
  dock.get('/show-controls', (_req, res) => {
    const { wsPort } = settings.get('server')
    if (!Number.isInteger(wsPort) || wsPort < 1 || wsPort > 65535) {
      res.sendStatus(503)
      return
    }
    const nonce = randomUUID().replaceAll('-', '')
    res.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src ws://127.0.0.1:${wsPort}; frame-ancestors 'self'; base-uri 'none'`)
    res.type('html').send(buildDockHTML(wsPort, nonce))
  })
  dock.use('/assets', express.static(join(renderer, 'assets'), { index: false, dotfiles: 'deny' }))
  dock.get('/media/:id', async (req, res) => {
    if (!valid(req.query.key)) { res.sendStatus(401); return }
    let disconnected = false
    res.on('close', () => { disconnected = true })
    try {
      const range = req.get('Range')
      const response = await serveBrowseCopy(new Request(`bb-flipbook://browse/${encodeURIComponent(req.params.id)}`, {
        method: req.method, headers: range ? { Range: range } : {},
      }))
      if (disconnected || res.destroyed) {
        await response.body?.cancel()
        return
      }
      response.headers.forEach((value, name) => res.set(name, value))
      res.status(response.status)
      if (!response.body) { res.end(); return }
      const stream = Readable.fromWeb(response.body as import('stream/web').ReadableStream)
      await pipeline(stream, res)
    } catch {
      if (!res.headersSent && !res.destroyed) res.sendStatus(500)
    }
  })

  dock.post('/control/:action', express.json({ limit: '8kb' }), async (req, res) => {
    const bearer = /^Bearer ([a-f0-9]{64})$/i.exec(req.get('Authorization') ?? '')?.[1]
    if (!valid(bearer)) { res.sendStatus(401); return }
    try {
      const { config, id, frame, preset, gesture, host, inverted, speeds, zoom, eventId, streamId, image, mode, trackingSpeed, ev, volume, profileRevision, change, camera, pair } = req.body ?? {}
      let result: unknown = null
      switch (req.params.action) {
        case 'stream-preset': result = await streamPreset(mode, profileRevision); break
        case 'status': result = { config: settings.get('stationCapture'), status: getStationCaptureStatus() }; break
        case 'event-audience': result = await readDockAudience(eventId, streamId, currentSession?.controlPipe); break
        case 'event-audience-config': result = dockAudienceEvent(eventId); break
        case 'event-audience-watch': await openDockAudienceWatch(eventId, streamId); break
        case 'screen':
          if (change !== undefined && !isScreenChange(change)) throw new Error('Unknown screen change.')
          result = change === undefined ? await screenStatus() : await changeScreen(change)
          break
        case 'camera-image': result = await cameraImage(image); break
        case 'camera-ev': result = await cameraExposureCompensation(ev); break
        case 'camera-audio-peak': result = await dockCameraPeak(currentSession?.obsPort ?? 0); break
        case 'camera-audio-volume': result = await dockCameraVolume(volume); break
        case 'camera-battery': result = await readTail2Battery(); break
        case 'tracking-status': {
          const [mode, zoom] = await Promise.all([cameraTrackingMode(), cameraTrackingZoom().catch(() => null)])
          result = { tracking: mode === null ? null : mode !== 'none', mode, zoom }
          break
        }
        case 'tracking-mode':
          if (mode !== undefined && !isTrackingMode(mode)) throw new Error('Choose Off, Single or Group.')
          result = await cameraTrackingMode(mode)
          if (mode !== undefined && result === null) throw new Error('Connect the Tail 2 to change tracking mode.')
          break
        case 'tracking-speed':
          if (trackingSpeed !== undefined && !isTrackingSpeed(trackingSpeed)) throw new Error('Choose a supported tracking speed.')
          result = await cameraTrackingSpeed(trackingSpeed)
          if (trackingSpeed !== undefined && result === null) throw new Error('Connect the Tail 2 to change tracking speed.')
          break
        case 'tracking-zoom': {
          if (zoom !== undefined && !isTrackingZoom(zoom)) throw new Error('Choose a supported Auto Zoom level.')
          result = await cameraTrackingZoom(zoom)
          break
        }
        case 'configure': configureStationCapture(config); break
        case 'choose-folder': result = await chooseCaptureFolder(); break
        case 'open-folder': await openCaptureFolder(); break
        case 'retry': retryBook(id); break
        case 'save-photo': {
          const library = getStationCaptureStatus()
          const book = library.books.find((entry) => entry.id === id && entry.state === 'ready')
          if (!book || !Number.isSafeInteger(frame) || frame < 0 || frame >= (book.frames ?? 0)) {
            throw new Error('Select a frame from a finished flip book.')
          }
          const photos = join(library.directory, 'Photos')
          await mkdir(photos, { recursive: true })
          await saveFrame(id, frame, join(photos, `frame-${frame + 1}-${randomUUID().slice(0, 8)}.jpg`))
          result = true
          break
        }
        case 'camera-host': {
          const slot = (camera ?? 1) as CameraId
          if (!CAMERA_IDS.includes(slot)) throw new Error('Choose camera 1, 2 or 3.')
          const key = cameraHostKeys[slot]
          if (host !== undefined) {
            const next = typeof host === 'string' ? host.trim() : null
            // Blank removes camera 2 or 3. Camera 1 always has an address.
            if (next === null || (next === '' ? slot === 1 : !/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(next))) {
              throw new Error('Enter a camera IP address or hostname.')
            }
            if (next && CAMERA_IDS.some((id) => id !== slot && (settings.get(cameraHostKeys[id]) ?? '').trim() === next)) {
              throw new Error('Another camera already uses that address.')
            }
            settings.set(key, next)
            if (!next && settings.get('activeCameraId') === slot) setActiveCamera(1)
            resetCameraConnection()
            sendToWindows(IPC.SETTINGS_CAMERA_HOSTS, null)
          }
          result = settings.get(key) ?? ''
          break
        }
        case 'camera-find': {
          const taken = CAMERA_IDS.filter((id) => id !== camera).map((id) => (settings.get(cameraHostKeys[id]) ?? '').trim())
          const found = await discoverCamera(taken.filter(Boolean))
          if (!found.host) throw new Error('No unassigned camera answered on this network.')
          result = found.host
          break
        }
        case 'cameras':
          if (camera !== undefined) {
            if (!CAMERA_IDS.includes(camera)) throw new Error('Choose camera 1, 2 or 3.')
            cancelDockPresetHold()
            setActiveCamera(camera)
          }
          result = cameraList()
          break
        case 'camera-pair':
          if (typeof pair !== 'boolean') throw new Error('Choose one camera or both.')
          settings.set('xboxTwoCameras', pair)
          sendToWindows(IPC.SETTINGS_CAMERA_HOSTS, null) // the pad's window re-reads its settings
          result = cameraList()
          break
        case 'camera-invert-y':
          if (inverted !== undefined) {
            if (typeof inverted !== 'boolean') throw new Error('Choose whether to invert vertical tilt.')
            settings.set('xboxInvertVertical', inverted)
            for (const window of BrowserWindow.getAllWindows()) {
              if (!window.isDestroyed()) window.webContents.send(IPC.SETTINGS_XBOX_INVERT_VERTICAL, inverted)
            }
          }
          result = settings.get('xboxInvertVertical') === true
          break
        case 'camera-motion': {
          const defaults = defaultXboxMotionSpeeds(settings.get('cameraStickMaxSpeed'))
          if (speeds !== undefined) {
            if (speeds !== null && !isXboxMotionSpeeds(speeds)) {
              throw new Error('Choose pan and tilt speeds from 1 to 178 and a zoom speed from 1 to 10.')
            }
            const next = speeds === null ? null : { pan: speeds.pan, tilt: speeds.tilt, zoom: speeds.zoom }
            settings.set('xboxMotionSpeeds', next)
            for (const window of BrowserWindow.getAllWindows()) {
              if (!window.isDestroyed()) window.webContents.send(IPC.SETTINGS_XBOX_MOTION_SPEEDS, next)
            }
          }
          const saved = settings.get('xboxMotionSpeeds')
          result = { speeds: isXboxMotionSpeeds(saved) ? saved : defaults, defaults }
          break
        }
        case 'camera-home': goHomeViaCamera(); break
        case 'preset-feedback': result = getDockPresetFeedback(); break
        case 'preset-gesture': await dockPresetGesture('dock', preset, gesture); break
        case 'camera-preset':
          if (!Number.isInteger(preset) || preset < 1 || preset > 8) throw new Error('Choose a preset from 1 to 8.')
          recallCameraPreset(preset)
          break
        case 'tracking-on':
        case 'tracking-off':
          result = await cameraTrackingState(req.params.action === 'tracking-on')
          if (result === null) throw new Error('Connect the Tail 2 to change Auto tracking.')
          break
        case 'obs-source': await addCameraSource(); break
        case 'open-companion': openCompanion(); break
        default: res.sendStatus(404); return
      }
      res.json({ result })
    } catch (error) { res.status(400).json({ error: (error as Error).message }) }
  })

  server = dock.listen(0, '127.0.0.1', () => {
    const address = server?.address()
    if (currentSession && address && typeof address !== 'string') {
      log.info(`Listening on loopback port ${address.port}`)
      announceDock(currentSession, address.port)
    }
  })
  server.once('error', (error) => { server = null; log.warn(error.message) })
}

export function stopObsPluginDock(): void {
  cancelDockPresetHold()
  stopIsoCameras()
  server?.close()
  server?.closeAllConnections()
  server = null
  currentSession = undefined
}
