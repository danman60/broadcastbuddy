// Magic-show cameras 2 and 3: one RTSP pull per camera, stream-copied (no re-encode) to OBS over
// local UDP and to its own file while OBS records. Camera 1 keeps the paced source and 4K archive.
// Also starts/stops the card recording inside every configured camera along with OBS.
import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import fs from 'fs'
import path from 'path'
import { CAMERA_IDS, SCREEN_SCENE, type CameraId } from '../../shared/screenShow'
import { createLogger } from '../logger'
import { findFfmpeg } from './audioTranscription'
import * as obs from './obsConnection'
import * as settings from './settings'

const log = createLogger('isoCameras')
const reserveBytes = 5 * 1024 ** 3
export const isoRelayUrl = (camera: CameraId): string => `udp://127.0.0.1:${29800 + camera}`

interface Feed {
  host: string
  process: ChildProcessWithoutNullStreams | null
  restart?: NodeJS.Timeout
  lastData: number
  file: fs.WriteStream | null
  savedTo?: string
  error?: string
  fileError?: string // kept while the picture flows, unlike error
}

export interface CameraFeedStatus {
  live: boolean
  saving: boolean
  card: 'recording' | 'refused' | null
  error?: string
}

const feeds = new Map<CameraId, Feed>()
const cards = new Map<CameraId, { host: string; state: 'recording' | 'refused'; at: number }>()
let timer: NodeJS.Timeout | null = null
let ticking = false
let recording = false

const hostOf = (camera: CameraId): string => {
  const value = camera === 1 ? settings.get('cameraHost') : camera === 2 ? settings.get('cameraHost2') : settings.get('cameraHost3')
  return (value || '').trim()
}

export function isoArguments(host: string, camera: CameraId): string[] {
  return [
    '-hide_banner', '-nostats', '-loglevel', 'error',
    '-fflags', 'nobuffer', '-flags', 'low_delay', '-rtsp_transport', 'tcp', '-timeout', '5000000',
    '-i', /^\w+:\/\//.test(host) ? host : `rtsp://${host}/stream1`,
    // dump_extra repeats the codec setup at every keyframe, so a file or OBS can join mid-stream.
    ...['pipe:1', `${isoRelayUrl(camera)}?pkt_size=1316`].flatMap((output) => [
      '-map', '0', '-c', 'copy', '-bsf:v', 'dump_extra', '-f', 'mpegts', '-muxdelay', '0', '-flush_packets', '1', output,
    ]),
  ]
}

function folder(): string {
  return path.join(settings.get('stationCapture')?.folder || path.join(app.getPath('videos'), 'BroadcastBuddy'), 'Cameras')
}

function closeFile(feed: Feed): void {
  feed.file?.end()
  feed.file = null
}

const fullMessage = 'Disk almost full. Picture continues, camera file stopped.'

function diskFull(): boolean {
  const space = fs.statfsSync(folder())
  return space.bavail * space.bsize < reserveBytes
}

function openFile(camera: CameraId, feed: Feed): void {
  try {
    fs.mkdirSync(folder(), { recursive: true })
    if (diskFull()) { feed.fileError = fullMessage; return }
    const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '-')
    feed.savedTo = path.join(folder(), `${stamp} cam${camera}.ts`)
    const file = fs.createWriteStream(feed.savedTo, { flags: 'wx' })
    file.on('error', (error) => { feed.fileError = `Could not save the camera file: ${error.message}`; if (feed.file === file) feed.file = null })
    feed.file = file
    feed.fileError = undefined
    log.info(`Camera ${camera} saving to ${feed.savedTo}`)
  } catch (error) {
    feed.fileError = `Could not save the camera file: ${(error as Error).message}`
  }
}

function launch(camera: CameraId, feed: Feed): void {
  const child = spawn(findFfmpeg(), isoArguments(feed.host, camera), { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  feed.process = child
  let errors = ''
  child.stdin.on('error', () => {})
  child.stdout.on('data', (chunk: Buffer) => {
    if (feed.process !== child) return
    feed.lastData = Date.now()
    feed.error = undefined
    if (recording && !feed.file && !feed.fileError) openFile(camera, feed)
    feed.file?.write(chunk)
  })
  child.stderr.on('data', (chunk: Buffer) => { errors = (errors + chunk.toString()).slice(-600) })
  const ended = () => {
    if (feed.process !== child) return
    feed.process = null
    closeFile(feed) // a reconnect starts a new part, so every part plays on its own
    cards.delete(camera) // a rebooted camera has stopped its card: ask again once it is back
    feed.error = errors.trim().split('\n').pop() || 'Camera feed stopped.'
    log.warn(`Camera ${camera} feed ended: ${feed.error}`)
    feed.restart = setTimeout(() => { if (feeds.get(camera) === feed) launch(camera, feed) }, 2_000)
  }
  child.once('error', (error) => { errors = error.message; ended() })
  child.once('close', ended)
}

function drop(camera: CameraId): void {
  const feed = feeds.get(camera)
  if (!feed) return
  feeds.delete(camera)
  clearTimeout(feed.restart)
  closeFile(feed)
  const child = feed.process
  feed.process = null
  if (child) {
    child.stdin.end('q\n')
    setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill() }, 2_000).unref()
  }
}

async function card(camera: CameraId, host: string, on: boolean): Promise<void> {
  const port = camera === 1 ? settings.get('cameraPort') : camera === 2 ? settings.get('cameraPort2') : settings.get('cameraPort3')
  try {
    const response = await fetch(`http://${host}:${port || 80}/camera/sdk/record/control`, {
      method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(4_000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recording: on ? 'on' : 'off' }),
    })
    if (!response.ok) throw new Error(`camera answered ${response.status}`)
    log.info(`Camera ${camera} card recording ${on ? 'started' : 'stopped'}`)
    if (on) cards.set(camera, { host, state: 'recording', at: Date.now() })
    else cards.delete(camera)
  } catch (error) {
    log.warn(`Camera ${camera} card recording ${on ? 'start' : 'stop'} failed: ${(error as Error).message}`)
    // A failed stop stays listed as recording, so it is shown and retried.
    cards.set(camera, { host, state: on ? 'refused' : 'recording', at: Date.now() })
  }
}

async function tick(): Promise<void> {
  const { scenes } = await obs.sendRequest('GetSceneList') as { scenes: { sceneName: string }[] }
  const show = scenes.some((scene) => scene.sceneName === SCREEN_SCENE)
  const { inputs } = show
    ? await obs.sendRequest('GetInputList') as { inputs: { inputName: string }[] }
    : { inputs: [] }
  for (const camera of CAMERA_IDS) {
    if (camera === 1) continue
    const name = `Show Cam ${camera}`
    const host = hostOf(camera)
    let wanted = false
    if (host && inputs.some((input) => input.inputName === name)) {
      const { inputSettings } = await obs.sendRequest('GetInputSettings', { inputName: name }) as { inputSettings: { input?: string } }
      wanted = inputSettings.input === isoRelayUrl(camera)
    }
    if (!wanted || feeds.get(camera)?.host !== host) drop(camera)
    if (wanted && !feeds.has(camera)) {
      const feed: Feed = { host, process: null, lastData: 0, file: null }
      feeds.set(camera, feed)
      launch(camera, feed)
    }
  }

  const { outputActive } = await obs.sendRequest('GetRecordStatus') as { outputActive: boolean }
  const active = show && outputActive
  if (active !== recording) {
    recording = active
    for (const feed of feeds.values()) {
      feed.fileError = undefined
      if (!active) closeFile(feed)
    }
  }
  for (const feed of feeds.values()) {
    if (feed.file && diskFull()) { closeFile(feed); feed.fileError = fullMessage }
  }
  // Card recording follows OBS, including a camera added or reconnected mid-show.
  for (const camera of CAMERA_IDS) {
    const host = hostOf(camera)
    const current = cards.get(camera)
    const retry = current?.state === 'refused' && Date.now() - current.at > 30_000 // card inserted or camera back
    if (recording && host && (current?.host !== host || retry)) await card(camera, host, true)
    else if (!recording && current) {
      if (current.state === 'refused') cards.delete(camera)
      else if (Date.now() - current.at > 3_000) await card(camera, current.host, false)
    }
  }
}

export function startIsoCameras(): void {
  if (timer) return
  timer = setInterval(() => {
    if (ticking || !obs.isConnected()) return
    ticking = true
    void tick().catch((error) => log.debug(`Camera check: ${(error as Error).message}`)).finally(() => { ticking = false })
  }, 1_000)
}

export function stopIsoCameras(): void {
  if (timer) clearInterval(timer)
  timer = null
  recording = false
  for (const camera of CAMERA_IDS) drop(camera)
  cards.clear()
}

export function cameraFeedStatus(camera: CameraId): CameraFeedStatus {
  const feed = feeds.get(camera)
  return {
    live: Boolean(feed && Date.now() - feed.lastData < 3_000),
    saving: Boolean(feed?.file),
    card: cards.get(camera)?.state ?? null,
    error: feed?.fileError ?? (feed && Date.now() - feed.lastData < 3_000 ? undefined : feed?.error),
  }
}
