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
import { DEFAULT_STATION_CAPTURE } from '../shared/stationCapture'
import { IPC } from '../shared/types'
import { createLogger } from './logger'
import { getStationCaptureStatus, configureStationCapture, retryBook, saveFrame } from './services/stationCapture'
import { goHomeViaCamera, recallCameraPreset, resetCameraConnection, setCameraAutoMode } from './services/cameraDirector'
import { chooseCaptureFolder, openCaptureFolder, serveBrowseCopy } from './stationCaptureIpc'
import * as obs from './services/obsConnection'
import * as settings from './services/settings'
import { buildDockHTML } from './services/dockPage'

const log = createLogger('obsPluginDock')
const inputName = 'BroadcastBuddy Tail 2'
let server: Server | null = null
let currentSession: ObsPluginSession | undefined
let openCompanion: () => void

const pipePrefix = '\\\\.\\pipe\\BroadcastBuddyObs-'

export interface ObsPluginSession {
  key: string
  pipe: string
  parent: number
  obsPort: number
  password?: string
}

export function obsPluginSession(args: readonly string[]): ObsPluginSession | undefined {
  const value = (name: string) => args.find((argument) => argument.startsWith(name))?.slice(name.length)
  const key = value('--obs-plugin-key=')
  const pipe = value('--obs-plugin-pipe=')
  const parent = Number(value('--obs-plugin-parent='))
  const obsPort = Number(value('--obs-plugin-ws-port='))
  const password = value('--obs-plugin-ws-password=')
  if (!key || !/^[a-f0-9]{64}$/.test(key) || !pipe?.startsWith(pipePrefix) ||
      !/^[a-f0-9]{64}$/.test(pipe.slice(pipePrefix.length)) || !Number.isSafeInteger(parent) || parent < 1 ||
      !Number.isSafeInteger(obsPort) || obsPort < 0 || obsPort > 65535) return undefined
  return { key, pipe, parent, obsPort, password: password && /^(?:[a-f0-9]{2}){1,1024}$/.test(password)
    ? Buffer.from(password, 'hex').toString('utf8') : undefined }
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

export async function checkObsCameraReader(rtspUrl: string, obsPort: number): Promise<string | undefined> {
  if (!obs.isConnectedTo('127.0.0.1', obsPort)) return 'Waiting for OBS before opening the Tail 2 feed.'
  const address = rtspInputAddress(rtspUrl)
  if (!address) return
  const { inputs } = await obs.sendRequest('GetInputList', { inputKind: 'ffmpeg_source' }) as {
    inputs: Array<{ inputName: string }>
  }
  const sources = await Promise.all(inputs.map(async ({ inputName }) => {
    const { inputSettings } = await obs.sendRequest('GetInputSettings', { inputName }) as {
      inputSettings: { input?: string; is_local_file?: boolean; close_when_inactive?: boolean; restart_on_activate?: boolean }
    }
    return { inputName, inputSettings }
  }))
  for (const { inputName, inputSettings } of sources) {
    if (inputSettings.is_local_file || rtspInputAddress(inputSettings.input) !== address) continue
    const active = await obs.sendRequest('GetSourceActive', { sourceName: inputName }) as {
      videoActive: boolean; videoShowing: boolean
    }
    if (active.videoActive || active.videoShowing) {
      return `The direct camera source “${inputName}” is visible in OBS. Switch to BroadcastBuddy Tail 2.`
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
    if (beforeStop.videoActive || beforeStop.videoShowing) return `The direct camera source “${inputName}” is visible in OBS. Switch to BroadcastBuddy Tail 2.`
    await obs.sendRequest('TriggerMediaInputAction', { inputName, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP' })
    let stopped = false
    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(125)
      if (inactiveStates.has(await readState())) { stopped = true; break }
    }
    if (!stopped) return `Waiting for OBS to release the direct camera source “${inputName}”.`
    log.info(`Stopped inactive duplicate Tail 2 source: ${inputName}`)
  }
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
  const inputs = await obs.sendRequest('GetInputList') as { inputs?: Array<{ inputName: string }> }
  if (!inputs.inputs?.some((input) => input.inputName === inputName)) {
    await obs.sendRequest('CreateInput', { sceneName, inputName, inputKind: 'ffmpeg_source', inputSettings, sceneItemEnabled: true })
    return
  }
  const existing = await obs.sendRequest('GetInputSettings', { inputName }) as { inputKind: string; inputSettings: { input?: string } }
  if (existing.inputKind !== 'ffmpeg_source' || existing.inputSettings.input !== inputSettings.input) {
    throw new Error('An OBS source with that name already exists. Edit its Media Source URL in OBS.')
  }
  const result = await obs.sendRequest('GetSceneItemList', { sceneName }) as { sceneItems?: Array<{ sourceName: string }> }
  if (!result.sceneItems?.some((item) => item.sourceName === inputName)) {
    await obs.sendRequest('CreateSceneItem', { sceneName, sourceName: inputName, sceneItemEnabled: true })
  }
}

export function startObsPluginDock(session: ObsPluginSession, showCompanion: () => void): void {
  currentSession = session
  openCompanion = showCompanion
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
    if (!valid(req.get('Authorization')?.slice(7))) { res.sendStatus(401); return }
    try {
      const { config, id, frame, preset, host, inverted } = req.body ?? {}
      let result: unknown = null
      switch (req.params.action) {
        case 'status': result = { config: settings.get('stationCapture'), status: getStationCaptureStatus() }; break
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
        case 'camera-host':
          if (host !== undefined) {
            if (typeof host !== 'string' || !/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(host.trim())) throw new Error('Enter a camera IP address or hostname.')
            settings.set('cameraHost', host.trim())
            resetCameraConnection()
          }
          result = settings.get('cameraHost') ?? ''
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
        case 'camera-home': goHomeViaCamera(); break
        case 'camera-preset':
          if (!Number.isInteger(preset) || preset < 1 || preset > 8) throw new Error('Choose a preset from 1 to 8.')
          recallCameraPreset(preset)
          break
        case 'tracking-on': await setCameraAutoMode(true); break
        case 'tracking-off': await setCameraAutoMode(false); break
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
  server?.close()
  server?.closeAllConnections()
  server = null
  currentSession = undefined
}
