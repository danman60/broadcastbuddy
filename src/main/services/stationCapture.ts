// Based on CompSyncElectronApp's stationCapture.ts (076ee35). BroadcastBuddy
// uses OBS recording windows instead of CompSync routine IDs.
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { setTimeout as delay } from 'timers/promises'
import { createLogger } from '../logger'
import { DEFAULT_STATION_CAPTURE, type FlipBook, type PhotoCaptureIndicator, type StationCaptureSettings, type StationCaptureStatus } from '../../shared/stationCapture'
import { findFfmpeg } from './audioTranscription'
import { writeFileAtomic } from './fsAtomic'
import { captureArguments, encodeBrowse, extractFrame, runFfmpeg, type FrameIndex, type PreviewRelay } from './stationMedia'
import { isConnected, sendRequest, type RecordState } from './obsConnection'
import * as settings from './settings'

const log = createLogger('stationCapture')
const marginMs = 5_000
const waitForPiecesMs = 45_000
const uuidPattern = /^[0-9a-f-]{36}$/
const manifest = 'flip-book.json'
const minimumFreeBytes = 10 * 1024 ** 3
const activeManifest = 'recording-in-progress.json'
const cudaFeedError = /CUDA_ERROR|hwaccel initiali[sz]ation|no device available for decoder|device does not support decoding|failed setup for format cuda|cannot load (?:nvcuda|libcuda|nvcuvid)|no decoder surfaces left|scale_cuda|impossible to convert between the formats|unrecognized hwaccel/i
const missingCameraAudio = /Stream map ['"]?0:a:0['"]? matches no streams/i

export interface StationFeedRoute {
  relay?: PreviewRelay
  notice?: string
}

interface CaptureJob extends FlipBook {
  stoppedAt: number
}

interface Segment {
  file: string
  start: number
  end: number
  bytes: number
}

let config = { ...DEFAULT_STATION_CAPTURE }
let feed: StationCaptureStatus['feed'] = 'off'
let child: ChildProcessWithoutNullStreams | null = null
let archiveRunning = false
let sampledFile = ''
let sampledBytes = 0
let lastArchiveWrite = 0
let photoCapture: PhotoCaptureIndicator = 'off'
let onPhotoCaptureChanged: (() => void) | undefined
let spaceCheck: NodeJS.Timeout | null = null
let restart: NodeJS.Timeout | null = null
let captureWindow: { startedAt: number; id: string } | null = null
let queue: Promise<void> = Promise.resolve()
const jobs = new Map<string, CaptureJob>()
let queued = 0
let recordingRevision = 0
let captureDecode: 'cuda' | 'software' = 'cuda'
let cameraAudio = true
let resolveFeedRoute: ((config: StationCaptureSettings) => Promise<StationFeedRoute>) | undefined
let checkingCameraReader = false
let feedRouteRevision = 0
let feedNotice: string | undefined

const captureRoot = (): string => path.join(config.folder, 'BroadcastBuddy Capture')
const jobPath = (id: string): string => path.join(captureRoot(), 'Flip Books', id)
const sourcePath = (id: string): string => path.join(jobPath(id), 'source_4k60.mkv')
const browsePath = (id: string): string => path.join(jobPath(id), 'browse_1080p60.mp4')
const frameIndexPath = (id: string): string => path.join(jobPath(id), 'frame-index.json')

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/rtsp:\/\/[^\s]+/gi, '[camera URL]')
}

export function getPhotoCaptureIndicator(): PhotoCaptureIndicator {
  return photoCapture
}

export function setOnPhotoCaptureChanged(callback: () => void): void {
  onPhotoCaptureChanged = callback
}

function updatePhotoCapture(): void {
  let next: PhotoCaptureIndicator = 'off'
  if (feed === 'low-storage') next = 'low-storage'
  else if (config.enabled && lastArchiveWrite && Date.now() - lastArchiveWrite < 5_000) {
    next = captureWindow ? 'saving' : queued ? 'processing' : 'armed'
  } else if (queued && !captureWindow) next = 'processing'
  else if (captureWindow) next = 'interrupted'
  else if (config.enabled) next = 'waiting'
  if (photoCapture !== next) {
    photoCapture = next
    onPhotoCaptureChanged?.()
  }
}

function sampleArchive(run: string): void {
  const file = filesIn(run).filter((entry) => entry.isFile() && /^\d{9}\.mkv$/.test(entry.name))
    .map((entry) => entry.name).sort().at(-1)
  if (!file) return
  const size = fs.statSync(path.join(run, file)).size
  if (size > 0 && (file !== sampledFile || size > sampledBytes)) lastArchiveWrite = Date.now()
  sampledFile = file
  sampledBytes = size
}

function retryFeed(): void {
  if (!config.enabled || restart) return
  feed = 'retrying'
  updatePhotoCapture()
  restart = setTimeout(() => {
    restart = null
    void startFeed()
  }, 2_000)
}

function freeBytes(): number {
  const space = fs.statfsSync(config.folder)
  return space.bavail * space.bsize
}

async function startFeed(): Promise<void> {
  if (child || !config.enabled || checkingCameraReader) return
  let relay: PreviewRelay = 'udp'
  if (resolveFeedRoute) {
    const pending = config
    const routeRevision = feedRouteRevision
    checkingCameraReader = true
    try {
      const route = await resolveFeedRoute(pending)
      if (config !== pending || !pending.enabled || routeRevision !== feedRouteRevision) return
      feedNotice = route.notice
      if (route.notice) {
        retryFeed()
        return
      }
      relay = route.relay ?? 'udp'
    } catch (error) {
      if (config === pending && pending.enabled && routeRevision === feedRouteRevision) {
        const notice = 'OBS could not verify that the Tail 2 has one reader. Retrying.'
        if (feedNotice !== notice) log.warn(errorMessage(error))
        feedNotice = notice
        retryFeed()
      }
      return
    } finally {
      checkingCameraReader = false
      if (config !== pending || routeRevision !== feedRouteRevision) void startFeed()
    }
  }
  try {
    const binary = findFfmpeg()
    try {
      fs.mkdirSync(config.folder, { recursive: true })
      archiveRunning = freeBytes() >= minimumFreeBytes
    } catch (error) {
      archiveRunning = false
      log.warn(`Capture folder is unavailable: ${errorMessage(error)}`)
    }
    const run = path.join(captureRoot(), 'Camera Segments', randomUUID())
    const archive = archiveRunning ? { pieces: path.join(run, '%09d.mkv'), list: path.join(run, 'segments.csv') } : undefined
    if (archive) fs.mkdirSync(run, { recursive: true })
    else log.warn('Capture disk is below its reserve. Continuing the OBS feed without writing camera segments.')
    const launchConfig = config
    const decode = captureDecode
    const process = spawn(binary, captureArguments(config.rtspUrl, config.udpPort, archive, decode, relay, cameraAudio),
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    log.info(`Starting Tail 2 feed with ${decode === 'cuda' ? 'CUDA' : 'software'} decoding and scaling`)
    child = process
    sampledFile = ''
    sampledBytes = 0
    lastArchiveWrite = 0
    feed = 'connecting'
    updatePhotoCapture()
    let errors = ''
    let cudaFailed = false
    let audioMissing = false
    let pending = ''
    process.stdin.on('error', () => {})
    process.stdout.on('data', (chunk: Buffer) => {
      const lines = (pending + chunk.toString()).split('\n')
      pending = lines.pop() ?? ''
      if (process === child && lines.some((line) => /^frame=\s*[1-9]/.test(line))) {
        feed = archiveRunning ? 'live' : 'low-storage'
        if (relay !== 'udp' && !cameraAudio) feedNotice = 'Camera audio unavailable. Check the Tail 2 audio settings.'
        updatePhotoCapture()
      }
    })
    process.stderr.on('data', (chunk: Buffer) => {
      const message = errors + chunk.toString()
      if (decode === 'cuda' && cudaFeedError.test(message)) cudaFailed = true
      if (relay !== 'udp' && cameraAudio && missingCameraAudio.test(message)) audioMissing = true
      errors = message.slice(-1200)
    })
    process.once('error', (error) => { errors = error.message })
    process.once('close', (code) => {
      if (process !== child) return
      child = null
      lastArchiveWrite = 0
      if (spaceCheck) clearInterval(spaceCheck)
      spaceCheck = null
      if (config.enabled) {
        log.warn(`Camera feed exited (${code}): ${errorMessage(errors.trim())}`)
        if (code && cudaFailed && config === launchConfig) {
          captureDecode = 'software'
          log.warn('CUDA camera feed failed. Retrying with software decoding and scaling.')
        }
        if (code && audioMissing && config === launchConfig) {
          cameraAudio = false
          log.warn('Camera reported no audio track. Retrying the video feed.')
        }
        retryFeed()
      } else {
        feed = 'off'
        updatePhotoCapture()
      }
    })
    if (archive) spaceCheck = setInterval(() => {
      try {
        if (freeBytes() < minimumFreeBytes) {
          log.warn('Camera capture reached the disk reserve. Restarting the camera feed without archive writes.')
          stopFeed()
          return
        }
        sampleArchive(run)
      } catch (error) {
        log.warn(`Could not check the capture archive: ${errorMessage(error)}`)
        stopFeed()
      } finally {
        updatePhotoCapture()
      }
    }, 1_500)
  } catch (error) {
    log.warn(`Could not start camera feed: ${errorMessage(error)}`)
    retryFeed()
  }
}

function stopFeed(): void {
  if (restart) clearTimeout(restart)
  restart = null
  if (spaceCheck) clearInterval(spaceCheck)
  spaceCheck = null
  lastArchiveWrite = 0
  updatePhotoCapture()
  const process = child
  if (process) {
    process.stdin.end('q\n')
    const timeout = setTimeout(() => { if (process.exitCode === null && process.signalCode === null) process.kill() }, 3_000)
    timeout.unref()
    process.once('close', () => clearTimeout(timeout))
  }
}

function filesIn(folder: string): fs.Dirent[] {
  return fs.existsSync(folder) ? fs.readdirSync(folder, { withFileTypes: true }) : []
}

function segments(): Segment[] {
  const root = path.join(captureRoot(), 'Camera Segments')
  return filesIn(root).filter((dir) => dir.isDirectory() && uuidPattern.test(dir.name)).flatMap((dir) => {
    const run = path.join(root, dir.name)
    const list = path.join(run, 'segments.csv')
    if (!fs.existsSync(list)) return []
    // FFmpeg lists a segment only after it is closed. Its media duration, rather
    // than the trailer's wall-clock write time, determines how far it covers.
    return fs.readFileSync(list, 'utf8').split(/\r?\n/).flatMap((line) => {
      const [name, startSeconds, endSeconds] = line.split(',')
      if (!/^\d{9}\.mkv$/.test(name || '')) return []
      const duration = (Number(endSeconds) - Number(startSeconds)) * 1_000
      if (!(duration > 0)) return []
      const file = path.join(run, name)
      if (!fs.existsSync(file)) return []
      const stat = fs.statSync(file)
      return [{ file, start: stat.birthtimeMs, end: stat.birthtimeMs + duration, bytes: stat.size }]
    })
  }).sort((a, b) => a.start - b.start)
}

function saveJob(job: CaptureJob): void {
  const folder = jobPath(job.id)
  fs.mkdirSync(folder, { recursive: true })
  writeFileAtomic(path.join(folder, manifest), JSON.stringify(job, null, 2))
  jobs.set(job.id, job)
}

async function buildBrowse(binary: string, source: string, target: string) {
  if (captureDecode === 'cuda') {
    try {
      const result = await encodeBrowse(binary, source, target, true)
      if (!result.index) throw new Error('CUDA output did not provide a complete frame index.')
      log.info(`Decoded and scaled a ${result.frames}-frame flip book with CUDA`)
      return result
    } catch (error) {
      log.warn(`CUDA flip-book processing failed. Retrying with software: ${errorMessage(error)}`)
    }
  }
  return encodeBrowse(binary, source, target)
}

async function buildBook(job: CaptureJob): Promise<number> {
  const from = job.startedAt - marginMs
  const to = job.stoppedAt + marginMs
  const deadline = Date.now() + waitForPiecesMs
  let pieces: Segment[] = []
  do {
    pieces = segments().filter((piece) => piece.start < to && piece.end > from)
    if (pieces.length && pieces[pieces.length - 1].end >= to) break
    if (Date.now() >= deadline || (!config.enabled && !child)) break
    await delay(1_000)
  } while (true)
  const closed = pieces
  if (!closed.length) throw new Error('No completed camera segments overlap this OBS recording.')
  if (closed[0].start > job.startedAt + 1000 || closed[closed.length - 1].end < job.stoppedAt - 1000 ||
      closed.some((piece, index) => index > 0 && piece.start - closed[index - 1].end > 2_000)) {
    throw new Error('The camera feed did not cover the full OBS recording. The segments are saved in the capture folder.')
  }
  // Account for the assembled master and a smaller browse copy before writing.
  if (freeBytes() < minimumFreeBytes + closed.reduce((sum, piece) => sum + piece.bytes, 0) * 1.2) {
    throw new Error('Free up space in the capture folder before building this flip book. The camera segments are saved.')
  }
  const folder = jobPath(job.id)
  const listPath = path.join(folder, 'segments.txt')
  // FFmpeg's concat demuxer requires its own quote escaping, independent of shells.
  fs.writeFileSync(listPath, closed.map(({ file }) => `file '${path.relative(folder, file).split(path.sep).join('/')}'`).join('\n'))
  const end = Math.min(to, closed[closed.length - 1].end)
  const source = path.join(folder, 'assembling.mkv')
  const browse = path.join(folder, 'encoding.mp4')
  try {
    const binary = findFfmpeg()
    // Segment boundaries already start on keyframes. Keep the first overlapping
    // segment's beginning, since output-side seeking with stream copy can skip
    // past the recording start to a later keyframe.
    await runFfmpeg(binary, [
      '-f', 'concat', '-safe', '0', '-i', listPath,
      '-t', ((end - closed[0].start) / 1_000).toFixed(3), '-map', '0:v:0', '-c:v', 'copy', source,
    ])
    const { frames, index } = await buildBrowse(binary, source, browse)
    if (index?.ticks.some((tick, i) => i > 0 && (tick - index.ticks[i - 1]) * index.secondsPerTick > 2)) {
      throw new Error('The camera recording has a gap of more than two seconds. The camera segments are saved.')
    }
    if (!Number.isSafeInteger(frames) || frames < 1) throw new Error('The camera recording contained no decodable video frames.')
    await fs.promises.rename(source, sourcePath(job.id))
    await fs.promises.rename(browse, browsePath(job.id))
    writeFileAtomic(frameIndexPath(job.id), JSON.stringify(index ?? null))
    return frames
  } finally {
    await Promise.allSettled([fs.promises.rm(source, { force: true }), fs.promises.rm(browse, { force: true })])
  }
}

function enqueue(job: CaptureJob): void {
  queued++
  updatePhotoCapture()
  queue = queue.then(async () => {
    try {
      const frames = await buildBook(job)
      saveJob({ ...job, state: 'ready', frames, error: undefined })
      log.info(`Flip book ${job.id} ready (${frames} frames)`)
    } catch (error) {
      const message = errorMessage(error)
      log.warn(`Flip book ${job.id} failed: ${message}`)
      jobs.set(job.id, { ...job, state: 'failed', error: message })
      try { saveJob(jobs.get(job.id)!) } catch (writeError) {
        log.error(`Could not save flip-book status: ${errorMessage(writeError)}`)
      }
    } finally {
      queued--
      updatePhotoCapture()
    }
  })
}

function loadJobs(): void {
  jobs.clear()
  for (const entry of filesIn(path.join(captureRoot(), 'Flip Books'))) {
    if (!entry.isDirectory() || !uuidPattern.test(entry.name)) continue
    try {
      const job = JSON.parse(fs.readFileSync(path.join(jobPath(entry.name), manifest), 'utf-8')) as CaptureJob
      if (job.id !== entry.name || !Number.isFinite(job.startedAt) || !Number.isFinite(job.stoppedAt)) continue
      jobs.set(job.id, job)
      if (job.state === 'processing') enqueue(job)
    } catch (error) {
      log.warn(`Could not open flip book ${entry.name}: ${errorMessage(error)}`)
    }
  }
}

export function initStationCapture(resolveRoute?: typeof resolveFeedRoute): void {
  resolveFeedRoute = resolveRoute
  config = { ...DEFAULT_STATION_CAPTURE, ...settings.get('stationCapture') }
  if (!config.folder) return
  try {
    loadJobs()
    const marker = path.join(captureRoot(), activeManifest)
    if (config.enabled && fs.existsSync(marker)) {
      const saved = JSON.parse(fs.readFileSync(marker, 'utf-8')) as typeof captureWindow
      if (saved && uuidPattern.test(saved.id) && Number.isFinite(saved.startedAt) && !jobs.has(saved.id)) captureWindow = saved
    }
  } catch (error) {
    log.warn(`Could not open capture folder: ${errorMessage(error)}`)
  }
  void startFeed()
}

export function refreshStationPreview(): void {
  feedRouteRevision++
  if (child) stopFeed()
  else void startFeed()
}

export function stopStationCapture(): void {
  config.enabled = false
  feedNotice = undefined
  stopFeed()
}

export function configureStationCapture(next: StationCaptureSettings): void {
  if (captureWindow || queued) throw new Error('Wait for the current OBS recording and flip books to finish.')
  const parsed = new URL(next.rtspUrl.trim())
  if (parsed.protocol !== 'rtsp:' || !parsed.hostname) throw new Error('Enter a valid RTSP camera URL.')
  if (!Number.isInteger(next.udpPort) || next.udpPort < 1024 || next.udpPort > 65535) {
    throw new Error('Enter a UDP port between 1024 and 65535.')
  }
  const folder = next.folder.trim()
  if ((folder && !path.isAbsolute(folder)) || (next.enabled && !folder)) throw new Error('Choose a capture folder.')
  if (folder) {
    fs.mkdirSync(folder, { recursive: true })
    fs.accessSync(folder, fs.constants.W_OK)
  }
  settings.set('stationCapture', { ...next, folder, rtspUrl: parsed.toString() })
  config = { ...next, folder, rtspUrl: parsed.toString() }
  feedNotice = undefined
  captureDecode = 'cuda'
  cameraAudio = true
  jobs.clear()
  if (folder) loadJobs()
  stopFeed()
  // The old process's close handler schedules the new process after graceful shutdown.
  if (!child) {
    feed = 'off'
    void startFeed()
  }
  void reconcileObsRecording()
}

function startRecordingWindow(startedAt: number): void {
  if (captureWindow) return
  captureWindow = { id: randomUUID(), startedAt }
  updatePhotoCapture()
  const root = captureRoot()
  fs.mkdirSync(root, { recursive: true })
  writeFileAtomic(path.join(root, activeManifest), JSON.stringify(captureWindow))
}

export function markRecordingInterrupted(): void {
  if (!captureWindow) return
  const interrupted: CaptureJob = {
    ...captureWindow,
    stoppedAt: captureWindow.startedAt,
    obsRecording: '',
    state: 'failed',
    retryable: false,
    error: 'BroadcastBuddy lost the OBS recording connection. The original camera segments are in the capture folder.',
  }
  try {
    saveJob(interrupted)
    clearRecordingMarker()
  } catch (error) {
    jobs.set(interrupted.id, interrupted)
    log.warn(`Could not save interrupted OBS recording: ${errorMessage(error)}`)
  }
  captureWindow = null
  updatePhotoCapture()
}

export async function reconcileObsRecording(attempt = 0): Promise<void> {
  if (!config.enabled || !isConnected()) return
  const revision = recordingRevision
  try {
    const state = await sendRequest('GetRecordStatus') as { outputActive?: boolean; outputDuration?: number } | null
    if (revision !== recordingRevision || !config.enabled || !state) return
    // OBS reports the current duration without the prior recording's identity
    // or stop time. Preserve the previous window if its stop was missed.
    markRecordingInterrupted()
    if (state.outputActive) {
      startRecordingWindow(Date.now() - Math.max(0, state.outputDuration ?? 0))
    }
  } catch (error) {
    if (attempt < 5 && revision === recordingRevision && isConnected()) {
      const retry = setTimeout(() => {
        if (revision === recordingRevision) void reconcileObsRecording(attempt + 1)
      }, 1_000)
      retry.unref()
    } else {
      log.warn(`Could not reconcile OBS recording: ${errorMessage(error)}`)
    }
  }
}

export function onObsRecordState(state: RecordState): void {
  recordingRevision++
  if (!config.enabled || !config.folder) return
  if (state.active) {
    markRecordingInterrupted()
    try { startRecordingWindow(Date.now()) } catch (error) {
      log.error(`Could not save recording start: ${errorMessage(error)}`)
    }
    return
  }
  finishRecordingWindow(state.outputPath || '', Date.now())
}

function finishRecordingWindow(obsRecording: string, stoppedAt: number): void {
  if (!captureWindow) return
  const job: CaptureJob = {
    ...captureWindow,
    obsRecording,
    stoppedAt: Math.max(captureWindow.startedAt, stoppedAt),
    state: 'processing',
  }
  captureWindow = null
  try {
    saveJob(job)
    enqueue(job)
    clearRecordingMarker()
  } catch (error) {
    const message = errorMessage(error)
    log.error(`Could not save recording window: ${message}`)
    jobs.set(job.id, { ...job, state: 'failed', error: message })
  }
}

function clearRecordingMarker(): void {
  try { writeFileAtomic(path.join(captureRoot(), activeManifest), 'null') } catch (error) {
    log.warn(`Could not clear recording marker: ${errorMessage(error)}`)
  }
}

export function getStationCaptureStatus(): StationCaptureStatus {
  return {
    feed,
    feedNotice,
    photoCapture,
    recording: captureWindow !== null,
    directory: config.folder ? captureRoot() : '',
    books: [...jobs.values()].sort((a, b) => b.startedAt - a.startedAt),
  }
}

export function retryBook(id: string): void {
  const job = jobs.get(id)
  if (!job || job.state !== 'failed' || job.retryable === false) return
  const pending: CaptureJob = { ...job, state: 'processing', error: undefined }
  saveJob(pending)
  enqueue(pending)
}

export function getBrowseFile(id: string): string | null {
  return jobs.get(id)?.state === 'ready' ? browsePath(id) : null
}

export async function saveFrame(id: string, frame: number, target: string): Promise<void> {
  const job = jobs.get(id)
  if (job?.state !== 'ready' || !Number.isSafeInteger(frame) || frame < 0 || frame >= (job.frames ?? 0)) {
    throw new Error('Select a frame from a finished flip book.')
  }
  const temp = `${target}.${randomUUID()}.jpg`
  // Books created without an index still support exact sequential extraction.
  const index = await fs.promises.readFile(frameIndexPath(id), 'utf8')
    .then((raw) => JSON.parse(raw) as FrameIndex | null).catch(() => null)
  try {
    if (await extractFrame(findFfmpeg(), sourcePath(id), frame, temp, index ?? undefined) !== 1) throw new Error('The selected frame could not be decoded.')
    await fs.promises.rename(temp, target)
  } finally {
    await fs.promises.rm(temp, { force: true })
  }
}
