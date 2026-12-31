/**
 * cameraDirector — GUARDED, OPT-IN OBSBOT camera control.
 *
 * Entirely dormant unless the camera feature is ACTIVE. The feature is active
 * when EITHER the operator flips Auto Mode on (`cameraAutoMode === true`) OR a
 * `cameraHost` IP is configured. When active, the host resolves to the operator's
 * `cameraHost` if set, otherwise the OBSBOT USB/RNDIS default `192.168.88.10`
 * (plug-and-play — no IP typing). See `resolveCameraHost` / `isCameraFeatureActive`.
 *
 * Two distinct guard layers:
 *  - applyRoutineForTrigger (auto-frame on trigger fire) requires `cameraAutoMode`
 *    to be TRUE in addition to a resolvable host + numeric dancerCount. With Auto
 *    Mode off the trigger path is a complete no-op (byte-identical to today).
 *  - Manual control / save-home / go-home / probe activate on the broader
 *    isCameraFeatureActive signal (auto-mode OR host) — the operator can drive the
 *    camera by hand the moment the feature is on.
 *
 * Design constraints (this is a SHIPPING production app):
 *  - ZERO behaviour change when the feature is inactive → every entry point
 *    early-returns before touching the camera package.
 *  - A camera failure must NEVER throw into the show flow → every async step is
 *    wrapped in try/catch and only logged. Helpers are fire-and-forget (detached).
 *  - The ESM-only `@compsync/camera` package is loaded via a dynamic import()
 *    (this file is bundled CJS) so a static ESM import can't break the build.
 *  - Isolated here so the feature is easy to remove or extend.
 */
import { CAMERA_IDS, type CameraId } from '../../shared/screenShow'
import * as os from 'os'
import { createLogger } from '../logger'
import * as settings from './settings'
import type { AppSettings } from '../../shared/types'
import { isCameraTrackingMode, isTrackingSpeed, isTrackingZoom, TRACKING_SPEED_CHOICES, TRACKING_ZOOM_CHOICES,
  type CameraBatteryStatus, type CameraTrackingMode, type TrackingMode, type TrackingSpeed, type TrackingZoom } from '../../shared/obsPlugin'

const logger = createLogger('camera')

// OBSBOT USB/RNDIS single-cable fixed address — the SDK default. Used as the
// host fallback when the feature is active but no cameraHost was typed.
const DEFAULT_CAMERA_HOST = '192.168.88.10'

// Continuous 10Hz commands — excluded from per-command logging so the joystick/zoom
// stream doesn't flood the log. Discrete pose commands (recenter/preset/home/ai) log.
const QUIET_CAM_LABELS = new Set(['nudge', 'zoom', 'nudge-xy', 'zoom-velocity'])

// Lazily-resolved package module + connected Director singleton, keyed by the
// host they were built for (so a host change rebuilds rather than reusing a
// stale connection).
type CameraModule = typeof import('@compsync/camera')

// The subset of the ICamera HAL we drive for manual control (lives on Director.cam).
interface CameraHal {
  gimbalVelocity: (dir: 'up' | 'down' | 'left' | 'right', speed: number) => void
  gimbalVelocityXY: (yaw: number, pitch: number) => void
  gimbalStop: (dir: 'up' | 'down' | 'left' | 'right') => void
  gimbalStopAll: () => void
  zoomTo: (target: number, speed: number) => void
  zoomToRatio: (ratio: number, speed: number) => void
  zoomVelocity: (dir: 'in' | 'out', speed: number) => void
  stopZoom: () => void | Promise<void>
  resetGimbal: () => void
  setAiEnable: (enable: boolean) => void
  triggerPreset: (n: number) => void
  setPreset: (id: number, name?: string) => void
  deletePreset: (id: number) => void
  setTrackingSpeed: (mode: number) => void
  setZoom: (level: number) => void
  setAiMode: (mode: 0 | 1) => void
  setAutoZoom: (aiMode: 0 | 1, tier: number) => void
  setOnlyMe: (on: boolean) => void
  setRecording: (on: boolean) => void
  setExposureMode: (mode: 'auto' | 'manual') => void
  setEvBias: (ev: number) => void
  setManualIso: (iso: number) => void
  setManualShutter: (shutter: string) => void
  setWhiteBalance: (mode: 'auto' | 'daylight' | 'fluorescent' | 'tungsten' | 'cloudy' | 'manual', temperature?: number) => void
  setAfMode: (mode: 'afc' | 'afs' | 'mf') => void
  setManualFocus: (position: number) => void
  getGimbalPos: (deviceIndex?: number) => void | Promise<unknown>
  getZoomInfo: (deviceIndex?: number) => void | Promise<unknown>
  connect: () => Promise<void>
}

/** Manual image-control command from the operator panel (white balance / exposure / focus). */
export type CameraImageControl =
  | { kind: 'exposureMode'; mode: 'auto' | 'manual' }
  | { kind: 'evBias'; ev: number }
  | { kind: 'iso'; iso: number }
  | { kind: 'shutter'; shutter: string }
  | { kind: 'whiteBalance'; mode: 'auto' | 'daylight' | 'fluorescent' | 'tungsten' | 'cloudy' | 'manual'; temperature?: number }
  | { kind: 'afMode'; mode: 'afc' | 'afs' | 'mf' }
  | { kind: 'manualFocus'; position: number }

interface CameraDirector {
  saveHome: (name?: string) => unknown
  goHome: () => unknown
  cam: CameraHal
}

/**
 * The routine-lifecycle CADENCE state machine (from @compsync/camera). This REPLACES
 * the old dancerCount → framing-tier model: every routine (solo … production) runs the
 * same ESTABLISH → PUSH → AUTO_HOLD cadence, always group/multi, full-body, onlyMe OFF.
 * The dancer count is no longer used for framing. See RoutineCadence.ts in the package.
 */
interface RoutineCadence {
  onRoutineStart: () => void
  onRoutineEnd: () => void
  onSubjectLost: () => void
  onSubjectPresent: () => void
  reArmGroupAi: () => void
  saveWideHome: (name?: string) => void
  goIdleWide: () => void
  dispose: () => void
  readonly current: string
}

let cameraModulePromise: Promise<CameraModule | null> | null = null
// Multi-camera: one connected Director + cadence PER host, so both PTZ cameras
// stay connected simultaneously and switching the active camera is instant (no
// teardown/reconnect). Keyed by resolved host IP.
const directors = new Map<string, Promise<CameraDirector | null>>()
const cadences = new Map<string, RoutineCadence>()

/** The cadence state machine for a host's Director (null until built). */
function getCadence(host: string): RoutineCadence | null {
  return cadences.get(host) ?? null
}

async function loadCameraModule(): Promise<CameraModule | null> {
  if (!cameraModulePromise) {
    cameraModulePromise = (async () => {
      try {
        // Dynamic import keeps the ESM-only package out of the static CJS graph.
        return (await import('@compsync/camera')) as CameraModule
      } catch (err) {
        logger.error('Failed to load @compsync/camera module:', err)
        return null
      }
    })()
  }
  return cameraModulePromise
}

/**
 * Is the camera feature considered ACTIVE? True when the operator opted in via
 * Auto Mode OR explicitly configured a host IP. When false, EVERY entry point in
 * this module is a complete no-op (the camera stays fully off).
 */
export function isCameraFeatureActive(s: AppSettings = settings.getAll()): boolean {
  const autoMode = s.cameraAutoMode === true
  const host = (s.cameraHost || '').trim()
  const extra = [s.cameraHost2, s.cameraHost3].some((h) => (h || '').trim())
  return autoMode || host.length > 0 || extra
}

/**
 * The ACTIVE camera id (which PTZ the manual/Xbox/deck controls target). 1 or 2.
 * Default 1. Camera 1 is also the program/auto camera (routine cadence).
 */
export function getActiveCameraId(s: AppSettings = settings.getAll()): CameraId {
  const id = CAMERA_IDS.includes(s.activeCameraId as CameraId) ? s.activeCameraId as CameraId : 1
  // A removed camera must not keep the controls: fall back to camera 1.
  return id !== 1 && !(s[hostSetting[id]] || '').trim() ? 1 : id
}

const hostSetting = { 1: 'cameraHost', 2: 'cameraHost2', 3: 'cameraHost3' } as const

/**
 * Resolve a SPECIFIC camera's host. Camera 1 falls back to the OBSBOT default
 * (192.168.88.10) when active but blank (plug-and-play); camera 2 has NO default —
 * it's off unless an IP is typed. Returns null when the feature is inactive OR the
 * requested camera has no host.
 */
export function resolveCameraHostFor(id: CameraId, s: AppSettings = settings.getAll()): string | null {
  if (!isCameraFeatureActive(s)) return null
  if (id !== 1) return (s[hostSetting[id]] || '').trim() || null
  const h = (s.cameraHost || '').trim()
  return h || DEFAULT_CAMERA_HOST
}

/**
 * Resolve the host of the ACTIVE camera (manual/Xbox/deck target). When the active
 * camera (2) has no host configured, falls back to camera 1 so controls aren't dead.
 * Most control entry points resolve through here. Null = feature off / no camera.
 */
export function resolveCameraHost(s: AppSettings = settings.getAll()): string | null {
  if (!isCameraFeatureActive(s)) return null
  return resolveCameraHostFor(getActiveCameraId(s), s) ?? resolveCameraHostFor(1, s)
}

/** Host of the PROGRAM / auto camera (always camera 1) — drives the routine cadence. */
export function resolveProgramCameraHost(s: AppSettings = settings.getAll()): string | null {
  return resolveCameraHostFor(1, s)
}

/** Set which PTZ camera the manual/Xbox/deck controls drive (1 or 2). Persists. */
export function setActiveCamera(id: number): CameraId {
  const v: CameraId = CAMERA_IDS.includes(id as CameraId) ? id as CameraId : 1
  if (v !== 1 && !resolveCameraHostFor(v)) return getActiveCameraId() // no camera there: keep the one in hand
  settings.set('activeCameraId', v)
  logger.info(`Active PTZ camera = ${v}`)
  notifyActivity() // hoisted fn declaration (defined with the activity block below)
  return v
}

function resolvePort(s: AppSettings = settings.getAll()): number {
  const p = s.cameraPort
  return typeof p === 'number' && Number.isFinite(p) && p > 0 ? p : 80
}

/** HTTP port for a resolved host (camera 2's host uses cameraPort2). */
function resolvePortForHost(host: string, s: AppSettings = settings.getAll()): number {
  for (const [key, p] of [['cameraHost2', s.cameraPort2], ['cameraHost3', s.cameraPort3]] as const) {
    if ((s[key] || '').trim() === host) return typeof p === 'number' && Number.isFinite(p) && p > 0 ? p : 80
  }
  return resolvePort(s)
}

interface Tail2BatteryTelemetry {
  capacity?: unknown
  temperature?: unknown
  charging?: unknown
  adapter_plugged?: unknown
  online?: unknown
}

export async function readTail2Battery(): Promise<CameraBatteryStatus | null> {
  const configured = settings.getAll()
  const host = resolveCameraHost(configured)
  if (!host || !/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(host)) return null

  try {
    const port = resolvePortForHost(host, configured)
    const response = await fetch(`http://${host}:${port}/camera/test/status`, {
      redirect: 'error',
      signal: AbortSignal.timeout(2_000),
    })
    if (!response.ok) return null
    const body = await response.json() as { status?: {
      device?: { battery_status?: Tail2BatteryTelemetry }
      sync_push?: { dev_status?: {
        battery_status?: Tail2BatteryTelemetry
        connections?: { isBatteryOnline?: boolean }
      } }
    } } | null
    const device = body?.status?.device?.battery_status
    const live = body?.status?.sync_push?.dev_status
    if (device?.online === false || live?.connections?.isBatteryOnline === false) return null
    const battery = live?.battery_status
    const percent = battery?.capacity ?? device?.capacity
    if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) return null
    const temperature = battery?.temperature ?? device?.temperature
    return {
      percent: Math.round(percent),
      temperatureC: typeof temperature === 'number' && Number.isFinite(temperature) ? Math.round(temperature) : undefined,
      externalPower: typeof battery?.adapter_plugged === 'boolean' ? battery.adapter_plugged : undefined,
      charging: typeof battery?.charging === 'boolean' ? battery.charging : undefined,
    }
  } catch {
    return null
  }
}

/** Dock controls (tracking, image, mic, presets) act on the selected camera; camera 1 unless changed or named. */
export function selectedCameraSdkUrl(path: string, camera?: CameraId): string | null {
  const configured = settings.getAll()
  const host = camera ? resolveCameraHostFor(camera, configured) : resolveCameraHost(configured)
  if (!host || !/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(host)) return null
  return `http://${host}:${resolvePortForHost(host, configured)}/camera/sdk/${path}`
}

async function readWriteTrackingZoom(url: string, next?: TrackingZoom): Promise<TrackingZoom | null> {
  const options = { redirect: 'error', signal: AbortSignal.timeout(3_000) } as const
  try {
    if (next !== undefined) {
      const write = await fetch(url, { ...options, method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: next }) })
      if (!write.ok) throw new Error(`Camera returned ${write.status}`)
    }
    const read = await fetch(url, options)
    if (!read.ok) throw new Error(`Camera returned ${read.status}`)
    const body = await read.json() as { type?: unknown } | null
    if (next !== undefined && body?.type !== next) throw new Error('Auto Zoom readback disagreed')
    return isTrackingZoom(body?.type) ? body.type : null
  } catch {
    throw new Error(next === undefined ? 'The Tail 2 Auto Zoom setting is unavailable.' : 'The Tail 2 did not confirm the Auto Zoom change.')
  }
}

let zoomQueue: Promise<TrackingZoom | null> = Promise.resolve(null)

export function cameraTrackingZoom(next?: TrackingZoom | -1 | 1): Promise<TrackingZoom | null> {
  const url = selectedCameraSdkUrl('ai/human/zoomtype', TRACKING_CAMERA)
  if (!url) return Promise.reject(new Error('Connect the Tail 2 to adjust Auto Zoom.'))
  const operation = zoomQueue.then(async () => {
    if (typeof next !== 'number') return readWriteTrackingZoom(url, next)
    const current = await readWriteTrackingZoom(url)
    const index = TRACKING_ZOOM_CHOICES.findIndex(({ value }) => value === current)
    if (index === -1) throw new Error('Choose a supported Auto Zoom level in the dock first.')
    const choice = TRACKING_ZOOM_CHOICES[index + next]
    return choice ? readWriteTrackingZoom(url, choice.value) : current
  })
  zoomQueue = operation.catch(() => null)
  return operation
}

async function readTrackingMode(url: string): Promise<CameraTrackingMode> {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2_000) })
  if (!response.ok) throw new Error('The Tail 2 tracking status is unavailable.')
  const { mode } = await response.json() as { mode?: unknown }
  if (!isCameraTrackingMode(mode)) throw new Error('The Tail 2 tracking status is unavailable.')
  return mode
}

let trackingQueue: Promise<void> = Promise.resolve()
let trackingEndpointGeneration = 0
settings.onCameraEndpointChange(() => { trackingEndpointGeneration++ })

// Owner 2026-12-31: "auto track needs to never touch cam 2". Tracking ignores the Control choice.
const TRACKING_CAMERA: CameraId = 1

function queueTracking<T>(path: string, readOnly: boolean, target: 'dock' | CameraId,
  command: (url: string, checkEndpoint: () => void) => Promise<T>): Promise<T | null> {
  const configured = settings.getAll()
  const host = target === 'dock' ? resolveCameraHostFor(TRACKING_CAMERA, configured) ?? DEFAULT_CAMERA_HOST : resolveCameraHostFor(target, configured)
  if (!host || !/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(host)) return Promise.resolve(null)
  const port = resolvePortForHost(host, configured)
  const url = `http://${host}:${port}/camera/sdk/${path}`
  const generation = trackingEndpointGeneration
  const checkEndpoint = () => {
    if (generation !== trackingEndpointGeneration) throw new Error('The camera changed. Reopen Tracking to read its settings.')
  }
  const operation = trackingQueue.then(async () => {
    checkEndpoint()
    const result = await command(url, checkEndpoint)
    checkEndpoint()
    return result
  })
  trackingQueue = operation.then(() => undefined, () => undefined)
  return readOnly ? operation.catch(() => null) : operation
}

async function writeTrackingSetting(url: string, body: object, message: string) {
  const response = await fetch(url, { method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(2_000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!response.ok) throw new Error(message)
}

export function cameraTrackingMode(action?: TrackingMode | boolean | 'toggle'): Promise<CameraTrackingMode | null> {
  return queueTracking('ai/workmode', action === undefined, 'dock', async (url, checkEndpoint) => {
    const endpoint = new URL(url).origin
    function remember(mode: CameraTrackingMode) {
      if (mode !== 'humanTrackingSingleMode' && mode !== 'humanTrackingGroupMode') return
      const modes = settings.get('cameraHumanTrackingModes') ?? {}
      if (modes[endpoint] !== mode) settings.set('cameraHumanTrackingModes', { ...modes, [endpoint]: mode })
    }
    const current = await readTrackingMode(url)
    checkEndpoint()
    remember(current)
    if (action === undefined) return current

    let next: TrackingMode | CameraTrackingMode | boolean = action === 'toggle' ? current === 'none' : action
    if (next === true) next = current === 'none' ? settings.get('cameraHumanTrackingModes')?.[endpoint] ?? 'humanTrackingSingleMode' : current
    if (next === false) next = 'none'
    if (next !== current) {
      const error = 'The Tail 2 did not confirm the tracking mode.'
      await writeTrackingSetting(url, { mode: next }, error)
      const verified = await readTrackingMode(url)
      checkEndpoint()
      if (verified !== next) throw new Error(error)
      remember(verified)
    }
    settings.set('cameraAutoMode', next !== 'none')
    return next
  })
}

export async function cameraTrackingState(action?: boolean | 'toggle'): Promise<boolean | null> {
  const mode = await cameraTrackingMode(action)
  return mode === null ? null : mode !== 'none'
}

export function cameraTrackingSpeed(next?: TrackingSpeed): Promise<TrackingSpeed | null> {
  return queueTracking('ai/trackspeed', next === undefined, 'dock', async (url) => {
    const error = 'The Tail 2 did not confirm the tracking speed.'
    if (next) await writeTrackingSetting(url, next.speed === 'customized'
      ? { speed: next.speed, horizontalSpeed: next.horizontalSpeed, verticalSpeed: next.verticalSpeed }
      : { speed: next.speed }, error)
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2_000) })
    if (!response.ok) throw new Error(next ? error : 'The Tail 2 tracking speed is unavailable.')
    const readback: unknown = await response.json()
    if (!isTrackingSpeed(readback) || (next && (next.speed !== readback.speed ||
      (next.speed === 'customized' && readback.speed === 'customized' &&
        (next.horizontalSpeed !== readback.horizontalSpeed || next.verticalSpeed !== readback.verticalSpeed))))) throw new Error(error)
    return readback.speed === 'customized'
      ? { speed: readback.speed, horizontalSpeed: readback.horizontalSpeed, verticalSpeed: readback.verticalSpeed }
      : { speed: readback.speed }
  })
}

export async function saveSelectedCameraPreset(preset: number, camera?: CameraId): Promise<void> {
  const url = selectedCameraSdkUrl('ptz/preset', camera)
  if (!url) throw new Error('Connect the Tail 2 to save a preset.')
  const read = async () => {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2_000) })
    if (!response.ok) throw new Error('Could not read Tail 2 presets.')
    type CameraPreset = { id: number; name?: string }
    const { presetList, presetlist } = await response.json() as { presetList?: CameraPreset[]; presetlist?: CameraPreset[] }
    const presets = presetList ?? presetlist
    if (!Array.isArray(presets)) throw new Error('The Tail 2 did not return its presets.')
    return presets.find(({ id }) => id === preset)
  }
  const original = await read()
  const name = original?.name ?? Buffer.from(`P${preset}`).toString('base64')
  const saved = await fetch(url, { method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(2_000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'set', id: preset, name }),
  })
  if (!saved.ok || !await read()) throw new Error('The Tail 2 did not confirm the preset save.')
}

function resolveFramingMode(s: AppSettings = settings.getAll()): 'recital' | 'competition' {
  return s.cameraFramingMode === 'competition' ? 'competition' : 'recital'
}

/**
 * Build (once per host) a connected Director. Returns null on any failure —
 * callers treat null as "camera unavailable, do nothing". The Director is built
 * with the operator's framing mode + port from settings.
 */
async function getDirector(host: string): Promise<CameraDirector | null> {
  let promise = directors.get(host)
  if (!promise) {
    promise = (async () => {
      try {
        const mod = await loadCameraModule()
        if (!mod) return null
        const { Director, RestCamera, RoutineCadence } = mod as CameraModule & {
          RoutineCadence: new (cam: unknown, opts?: unknown) => RoutineCadence
        }
        const s = settings.getAll()
        const cam = new RestCamera({ host, port: resolvePortForHost(host, s), dryRun: false })
        const director = new Director(cam, { mode: resolveFramingMode(s) }) as unknown as CameraDirector
        await director.cam.connect()
        // Build the routine-lifecycle cadence on the SAME connected HAL (one per host).
        cadences.set(host, new RoutineCadence(cam, {
          onTransition: (from: string, to: string) =>
            logger.info(`Camera[${host}] cadence: ${from} → ${to}`),
        }))
        logger.info(`OBSBOT camera connected at ${host}`)
        return director
      } catch (err) {
        logger.error(`Failed to connect OBSBOT camera at ${host}:`, err)
        directors.delete(host) // allow a later retry to rebuild
        return null
      }
    })()
    directors.set(host, promise)
  }
  return promise
}

/** Drop cached Director(s) so the next call rebuilds. host omitted = all cameras. */
function invalidateDirector(host?: string): void {
  const hosts = host ? [host] : [...directors.keys(), ...cadences.keys()]
  for (const h of new Set(hosts)) {
    const c = cadences.get(h)
    if (c) {
      try { c.dispose() } catch { /* ignore */ }
      cadences.delete(h)
    }
    directors.delete(h)
  }
}

// ── Breathing oscillation REMOVED ────────────────────────────────
// The old group "breathing" AutoZoom oscillation fought the camera's own AutoZoom
// (two things driving the framing tier) and is gone entirely. The routine-lifecycle
// CADENCE (RoutineCadence) now owns all framing motion: snap-wide → slow push →
// hand off to GROUP AutoZoom, which dynamically frames everyone. No oscillation.

/**
 * Derive a routine's dancer count from its NAME when no explicit count was set.
 * Recital programmes encode the routine TYPE in the name (Solo / Duet / Trio /
 * Group / class names) — and that type is all the camera framing needs
 * (dancerCount → routineType → framingProfile). This is a FALLBACK only: an
 * explicit count (FieldMapper / TriggerEditor / CC package) always wins, so this
 * never overwrites a real number.
 *
 * Returns:
 *   1  for a solo
 *   2  for a duet (keyword, or a bare "A & B" / "A/B" two-name title)
 *   3  for a trio
 *   4  for a quartet
 *   8  for any other named routine (group default → multi full-body framing)
 *   undefined when there's no name to read (camera stays put — no-op).
 *
 * Tunable: the group default (8) lands in the small_group band (full-body, multi)
 * which is the safe recital default — wide enough that the camera always frames a
 * group rather than getting stuck. Bands live in @compsync/camera routineType.ts.
 */
export function deriveDancerCount(name: string | undefined): number | undefined {
  if (!name || !name.trim()) return undefined
  const n = name.toLowerCase()

  // Explicit size keywords win first (a name like "Jazz/Tap Group" is a group,
  // not a duet — so group/ensemble/etc. are checked before the "&" / "/" rule).
  if (/\bsolo\b/.test(n)) return 1
  if (/\bduets?\b/.test(n)) return 2
  if (/\btrios?\b/.test(n)) return 3
  if (/\bquartets?\b/.test(n)) return 4
  if (/\b(group|groups|finale|production|ensemble|company|team|line|troupe|class|squad)\b/.test(n)) return 8

  // No size keyword: a bare two-name title ("Cassia & Rowan", "Anna/Beth") reads
  // as a duet. Guard against matching "&"/"/" inside a larger group title — only
  // fires when the title is short and contains exactly one separator.
  const sep = (n.match(/\s[&/]\s|&|\//g) || []).length
  if (sep === 1 && name.trim().split(/\s+/).length <= 5) return 2

  // Named routine, no size signal → group default (wide full-body, never stuck).
  return 8
}

/**
 * Routine advance → run the lifecycle CADENCE (the camera "follows" the routine).
 *
 * BB calls this on select / next / prev / fire, so each is treated as a routine
 * START: onRoutineStart() runs ESTABLISH → PUSH → AUTO_HOLD (always group/multi,
 * full-body, onlyMe OFF). The `dancerCount` param is RETAINED only for call-site
 * compatibility (and trigger-name logging) — the cadence does NOT use it: there is
 * no per-routine dancer-count framing tier anymore.
 *
 * No-op unless Auto Mode is ON and a host resolves. With Auto Mode off this is
 * byte-identical to the pre-feature fire path. Never throws — failures logged only.
 */
// Which code path asked — unexplained returns to Home on DART (2026-10-30) had no source in the log.
function callerOf(): string {
  return (new Error().stack ?? '').split('\n').slice(3, 5).map((l) => l.trim().replace(/^at /, '').replace(/\s*\(.*\)$/, '')).join(' < ')
}

export function applyRoutineForTrigger(dancerCount?: number | undefined): void {
  const caller = callerOf()
  try {
    const s = settings.getAll()
    // Auto-Mode guard: trigger-driven framing ONLY when the operator opted in.
    if (s.cameraAutoMode !== true) return // feature/auto OFF — complete no-op
    // Auto-framing always drives the PROGRAM camera (camera 1), independent of which
    // camera the operator is manually steering (active).
    const host = resolveProgramCameraHost(s)
    if (!host) return

    // Run async, detached — the show flow does not await the camera.
    void (async () => {
      try {
        const director = await getDirector(host)
        const cadence = getCadence(host)
        if (!director || !cadence) return
        // Every routine runs the SAME cadence — no count-derived framing.
        cadence.onRoutineStart()
        logger.info(`Camera cadence: onRoutineStart (dancerCount hint=${dancerCount ?? 'n/a'}, ignored for framing) via ${caller}`)
      } catch (err) {
        logger.error('Camera applyRoutine failed:', err)
      }
    })()
  } catch (err) {
    // Defensive — must never throw into the caller (trigger fire).
    logger.error('applyRoutineForTrigger guard failed:', err)
  }
}

/**
 * "Set Wide-Home": store the camera's CURRENT pose as the Home (wide stage) preset
 * that IDLE_WIDE / ESTABLISH recall. The operator manually frames the full stage,
 * then calls this to capture it. Routed through the cadence (same Home preset slot)
 * when available so the state machine and manual save stay in lock-step; falls back
 * to director.saveHome(). No-op unless the camera feature is active. Detached +
 * try/catch — never throws into the UI.
 */
export function saveHomeViaCamera(): void {
  try {
    const host = resolveCameraHost()
    if (!host) return // feature OFF — complete no-op

    void (async () => {
      try {
        const director = await getDirector(host)
        if (!director) return
        const cadence = getCadence(host)
        if (cadence) cadence.saveWideHome()
        else director.saveHome()
        logger.info('Saved camera Wide-Home preset (operator-framed wide stage)')
      } catch (err) {
        logger.error('Camera saveHome failed:', err)
      }
    })()
  } catch (err) {
    logger.error('saveHomeViaCamera guard failed:', err)
  }
}

/** "Set Wide-Home" alias — the operator-facing name for saveHomeViaCamera(). */
export const setWideHomeViaCamera = saveHomeViaCamera

/**
 * Safety / panic: recall the static wide Home preset with AI tracking OFF. Used
 * between routines or as the operator's instant override. No-op unless the camera
 * feature is active. Detached + try/catch — never throws into the UI.
 */
export function goHomeViaCamera(): void {
  const caller = callerOf()
  try {
    const host = resolveCameraHost()
    if (!host) return // feature OFF — complete no-op

    void (async () => {
      try {
        const director = await getDirector(host)
        if (!director) return
        // Route through the cadence (goIdleWide) when available: it cancels any
        // in-flight ESTABLISH→PUSH→AUTO_HOLD cascade and lost-timer, then does the
        // AI-off + Home recall — keeping the state machine coherent. Falls back to
        // director.goHome() (identical wire) if the cadence isn't built yet.
        const cadence = getCadence(host)
        if (cadence) cadence.goIdleWide()
        else director.goHome()
        logger.info(`Camera went to Home (safety wide, AI off, cadence IDLE_WIDE) via ${caller}`)
      } catch (err) {
        logger.error('Camera goHome failed:', err)
      }
    })()
  } catch (err) {
    logger.error('goHomeViaCamera guard failed:', err)
  }
}

// ── Connection probe ────────────────────────────────────────────────────────

export interface CameraProbeResult {
  ok: boolean
  host: string
  reachable: boolean
  error?: string
}

/**
 * Probe the camera connection. Resolves the host, (re)builds the Director's
 * RestCamera, runs connect() (a real GET /ai/workmode), and reports reachability.
 * NEVER throws — always resolves a result object. Backs a connection-status
 * indicator (UI added later).
 */
// ── Auto-discovery ───────────────────────────────────────────────
// Scan the private /24 subnet(s) this machine is on for the OBSBOT and return
// its IP. The camera answers GET <host>/camera/sdk/ai/workmode with 200 — that's
// the discovery signature (verified on real Tail 2). Works at any venue regardless
// of DHCP, no mDNS/extra deps. Used to auto-fill cameraHost when the camera's IP
// changes (the #1 field-failure risk).

export interface CameraDiscoverResult {
  found: boolean
  host?: string
  scanned: number
  subnets: string[]
}

/** The /24 prefixes (e.g. "192.168.0") for each non-internal PRIVATE IPv4 iface.
 * Skips Tailscale CGNAT (100.64/10), link-local, and public addresses. */
function privateSubnetPrefixes(): string[] {
  const prefixes = new Set<string>()
  const ifaces = os.networkInterfaces()
  for (const list of Object.values(ifaces)) {
    if (!list) continue
    for (const ni of list) {
      if (ni.internal || ni.family !== 'IPv4') continue
      const m = ni.address.match(/^(\d+)\.(\d+)\.(\d+)\.\d+$/)
      if (!m) continue
      const A = Number(m[1]), B = Number(m[2])
      const isPrivate =
        A === 10 || (A === 172 && B >= 16 && B <= 31) || (A === 192 && B === 168)
      if (isPrivate) prefixes.add(`${m[1]}.${m[2]}.${m[3]}`)
    }
  }
  return [...prefixes]
}

/** Probe one IP for the OBSBOT REST signature. Returns the IP on a 200, else null. */
async function probeObsbot(ip: string, port: number, timeoutMs: number): Promise<string | null> {
  const portPart = port === 80 ? '' : `:${port}`
  const url = `http://${ip}${portPart}/camera/sdk/ai/workmode`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    // A 200 is NOT enough: a router/gateway (typically x.x.x.1) answers ANY path
    // with its admin HTML page (200 + "<!DOCTYPE …"). The OBSBOT returns the REST
    // JSON `{"mode": "..."}`. Require a JSON body carrying `mode` so the gateway's
    // HTML catch-all can't masquerade as the camera.
    const text = await res.text()
    try {
      const body = JSON.parse(text)
      if (body && typeof body === 'object' && 'mode' in body) return ip
    } catch {
      /* HTML / non-JSON → not the camera */
    }
    return null
  } catch {
    return null // unreachable / timeout / non-OBSBOT — not the camera
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Discover the OBSBOT on the local network. Scans each private /24 in chunks,
 * returns the first host answering the REST signature. Never throws.
 */
export async function discoverCamera(taken: string[] = []): Promise<CameraDiscoverResult> {
  const port = resolvePort(settings.getAll())
  const subnets = privateSubnetPrefixes()
  const CHUNK = 64
  const TIMEOUT_MS = 1200
  let scanned = 0
  try {
    for (const prefix of subnets) {
      const ips = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`)
      for (let i = 0; i < ips.length; i += CHUNK) {
        const chunk = ips.slice(i, i + CHUNK)
        const results = await Promise.all(chunk.map((ip) => probeObsbot(ip, port, TIMEOUT_MS)))
        scanned += chunk.length
        const hit = results.find((r) => r !== null && !taken.includes(r))
        if (hit) {
          logger.info(`Camera discovered at ${hit} (scanned ${scanned} on ${subnets.join(', ')})`)
          return { found: true, host: hit, scanned, subnets }
        }
      }
    }
  } catch (err) {
    logger.error('Camera discovery failed:', err)
  }
  logger.info(`Camera discovery: none found (scanned ${scanned}, subnets ${subnets.join(', ') || 'none'})`)
  return { found: false, scanned, subnets }
}

/** Drop the cached Director (after a host change) so the next call reconnects. */
/** Health ping for the show monitor: true/false = camera answered/not; null = camera not configured. */
export async function pingCamera(id: CameraId): Promise<boolean | null> {
  const host = resolveCameraHostFor(id)
  if (!host) return null
  return (await probeObsbot(host, resolvePortForHost(host), 2000)) !== null
}

export function resetCameraConnection(): void {
  invalidateDirector()
}

export async function probeCameraConnection(): Promise<CameraProbeResult> {
  try {
    const host = resolveCameraHost()
    if (!host) {
      return { ok: false, host: '', reachable: false, error: 'Camera feature is off' }
    }
    const director = await getDirector(host)
    if (!director) {
      return { ok: false, host, reachable: false, error: 'Could not connect to camera' }
    }
    // getDirector already ran connect() successfully if it returned non-null;
    // run it again for a fresh reachability read.
    try {
      await director.cam.connect()
      return { ok: true, host, reachable: true }
    } catch (err) {
      return {
        ok: false,
        host,
        reachable: false,
        error: err instanceof Error ? err.message : String(err),
      }
    }
  } catch (err) {
    return {
      ok: false,
      host: '',
      reachable: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

// ── Manual control (each guarded + detached + try/catch, reuses the singleton) ─
// All are fire-and-forget no-ops unless the camera feature is active. They drive
// the underlying ICamera HAL (director.cam) directly.

/** Run `fn` against the connected HAL, detached + guarded. No-op when inactive. */
function withCam(label: string, fn: (cam: CameraHal) => void): void {
  try {
    const host = resolveCameraHost()
    if (!host) return // feature OFF — complete no-op

    void (async () => {
      try {
        const director = await getDirector(host)
        if (!director) return
        fn(director.cam)
        // Log discrete pose-affecting commands (so the test log shows exactly what
        // moved the camera, e.g. a recenter/preset that sent it "up"). Skip the
        // continuous 10Hz joystick/zoom velocity labels — they would flood the log.
        if (!QUIET_CAM_LABELS.has(label)) logger.info(`Camera cmd: ${label}`)
      } catch (err) {
        logger.error(`Camera ${label} failed:`, err)
      }
    })()
  } catch (err) {
    logger.error(`${label} guard failed:`, err)
  }
}

/** Nudge the gimbal in a direction at a velocity, or stop that axis. */
export function nudgeCamera(
  dir: 'up' | 'down' | 'left' | 'right',
  speed: number,
  stop = false,
): void {
  withCam('nudge', (cam) => {
    if (stop) cam.gimbalStop(dir)
    else cam.gimbalVelocity(dir, speed)
  })
}

/** Ramp zoom to an abstract target (0–100) at a speed (0–10). */
export function zoomCamera(target: number, speed: number): void {
  withCam('zoom', (cam) => cam.zoomTo(target, speed))
}

/**
 * Recentre = RETURN TO THE STAGE VIEW. Recalls the operator-set Home (wide stage)
 * preset with AI off — NOT the camera's factory gimbal reset (which points at the
 * unit's mechanical centre, i.e. "straight up" on this mount). The recital wants the
 * camera to always fall back to the stage shot, so Recenter and Go-Home are the same
 * return-to-stage action. (Set the stage view first via Set Home.)
 */
export function recenterCamera(): void {
  goHomeViaCamera()
}

/** Recall stored preset n. */
export function recallCameraPreset(n: number): void {
  recallCameraPresetFor(getActiveCameraId(), n)
}

/**
 * Choreographed camera MOVE — the reusable primitive behind named moves
 * (Audience Sweep, Stage Sweep, and future operator-built moves). Snaps to preset
 * `fromId`, then over `durationMs` slowly pans (velocity-interpolates yaw+pitch)
 * toward preset `toId`, then recalls `toId` to land exactly. Fully guarded /
 * detached / no-op unless a camera host is set. Never throws back to the caller.
 */
// Abort generation for choreographed moves (sweeps/glides). Bumping it makes
// every in-flight sweep loop bail before its next preset recall — the panic-STOP
// path. Firmware preset trajectories themselves can't be aborted; this stops the
// move at the current leg instead of letting the remaining legs fire.
let moveGeneration = 0
export function abortCameraMoves(): void {
  moveGeneration++
  setSweepRunning(false)
}

// ── PTZ activity (for the WS state broadcast → deck faces / tablet popup) ────
// wsHub registers a notifier at startup; cameraDirector can't import wsHub
// (wsHub imports us), so the hook is injected.
let sweepRunning = false
let onActivityChanged: (() => void) | null = null
export function setOnCameraActivityChanged(cb: (() => void) | null): void {
  onActivityChanged = cb
}
export function notifyActivity(): void {
  try {
    onActivityChanged?.()
  } catch {
    /* ignore */
  }
}
function setSweepRunning(on: boolean): void {
  if (sweepRunning === on) return
  sweepRunning = on
  notifyActivity()
}
// Last preset recall, shown as "moving" until the Tail 2 has had time to arrive (no pose read-back:
// wide↔tight zoom travel measured 12-14 s on DART 2026-10-29).
const RECALL_SETTLE_MS = 14_000
let recalling: { cam: CameraId; slot: number } | null = null
let recallTimer: NodeJS.Timeout | null = null
function noteRecall(cam: CameraId, slot: number): void {
  recalling = { cam, slot }
  if (recallTimer) clearTimeout(recallTimer)
  recallTimer = setTimeout(() => { recalling = null; notifyActivity() }, RECALL_SETTLE_MS)
  notifyActivity()
}
export function getCameraActivity(): { activeCam: CameraId; sweepRunning: boolean; bounceRunning: boolean; recalling: { cam: CameraId; slot: number } | null } {
  return { activeCam: getActiveCameraId(), sweepRunning, bounceRunning: bounces.size > 0, recalling }
}

// ── BOUNCE program: continuous velocity ping-pong ("auto-pan" / cruise mode) ──
// The Tail 2 can't glide between two presets (no pose read-back), so "always
// slow motion" is built from the one primitive that IS perfectly smooth: constant
// LOW gimbal velocity. The program recalls an optional start preset, eases the
// gimbal up to a cruise velocity (cosine ramp — never a step), cruises for
// `legSec`, eases through a reversal to the opposite velocity, cruises back, and
// repeats forever. The operator tunes speed + leg time so each end of the bounce
// lands on the framing of the far preset (0.78°/s per velocity unit).
// One bounce per camera; starting a new one replaces it. Killed by stopBounce,
// cameraStop (panic), or any abortCameraMoves() bump (moveGeneration check).
export interface BounceConfig {
  camera: CameraId
  preset?: number // start preset to recall before the first leg
  yaw: number // signed cruise yaw velocity (units; + = right first)
  pitch: number // signed cruise pitch velocity
  legSec: number // cruise seconds per direction
  easeSec?: number // reversal ease seconds (default 2.5)
}

const BOUNCE_TICK_MS = 100
const bounces = new Map<CameraId, { timer: NodeJS.Timeout }>()

export function stopBounce(camera: CameraId): void {
  const b = bounces.get(camera)
  if (!b) return
  clearInterval(b.timer)
  bounces.delete(camera)
  nudgeCameraXYFor(camera, 0, 0, true)
  logger.info(`Camera${camera} bounce stopped`)
  notifyActivity()
}

export function startBounce(cfg: BounceConfig): void {
  const cam = cfg.camera === 2 ? 2 : 1
  stopBounce(cam) // replace any running bounce on this camera
  const host = resolveCameraHostFor(cam)
  if (!host) return // camera not configured — no-op

  const yawV = Math.max(-178, Math.min(178, Math.round(cfg.yaw || 0)))
  const pitchV = Math.max(-178, Math.min(178, Math.round(cfg.pitch || 0)))
  if (yawV === 0 && pitchV === 0) return
  const legMs = Math.max(2000, Math.round((cfg.legSec || 15) * 1000))
  const easeMs = Math.max(1000, Math.round((cfg.easeSec ?? 4) * 1000))
  const gen = moveGeneration

  // Bounce is manual motion — the camera's AI tracker would fight it.
  setCameraAiEnableFor(cam, false)
  if (cfg.preset && Number.isInteger(cfg.preset)) recallCameraPresetFor(cam, cfg.preset)

  // Timeline per full cycle: ease-in is half a reversal (0→+V), so model the
  // cycle as: [reversal(-V→+V)] cruise(+V) [reversal(+V→-V)] cruise(-V), and
  // start `t` mid-first-reversal so the program opens with the 0→+V half-ramp.
  const cycleMs = 2 * legMs + 2 * easeMs
  const settleMs = cfg.preset ? 1500 : 0
  let t = -settleMs + easeMs / 2 // wait for the recall to settle, then half-ramp in

  const timer = setInterval(() => {
    if (gen !== moveGeneration) { stopBounce(cam); return } // panic/abort wins
    t += BOUNCE_TICK_MS
    if (t < 0) return // still settling on the start preset
    const tc = t % cycleMs
    // Phase → velocity multiplier m ∈ [-1, 1] (cosine-eased at both reversals).
    let m: number
    if (tc < easeMs) {
      m = -Math.cos((tc / easeMs) * Math.PI) // -1 → +1
    } else if (tc < easeMs + legMs) {
      m = 1
    } else if (tc < 2 * easeMs + legMs) {
      m = Math.cos(((tc - easeMs - legMs) / easeMs) * Math.PI) // +1 → -1
    } else {
      m = -1
    }
    nudgeCameraXYFor(cam, Math.round(yawV * m), Math.round(pitchV * m))
  }, BOUNCE_TICK_MS)

  bounces.set(cam, { timer })
  logger.info(`Camera${cam} bounce started (yaw ${yawV}, pitch ${pitchV}, leg ${legMs}ms, ease ${easeMs}ms${cfg.preset ? `, from P${cfg.preset}` : ''})`)
  notifyActivity()
}

/** True when any bounce program is running (state broadcast). */
export function isBounceRunning(): boolean {
  return bounces.size > 0
}

/**
 * SWEEP LOOP — preset-defined endless ping-pong: recall `fromId`, glide the
 * waypoint path to `toId`, then walk it back, forever, until abortCameraMoves()
 * (cameraStop / a repeat toggle press). Endpoints are EXACT preset framings
 * (native recalls), so unlike the velocity bounce nothing drifts overnight —
 * the unattended "always moving between my two shots" program. Each direction
 * is paced over `durationMs` (leg clamps as in sweepWaypoints). Motion per hop
 * is the firmware's own coordinated recall; add intermediate waypoint presets
 * for a slower, smoother read.
 */
export function startSweepLoop(fromId: number, toId: number, durationMs: number, waypoints?: number[]): void {
  const host = resolveCameraHost()
  if (!host) return
  const fwd = [fromId, ...(waypoints ?? []), toId].filter((n) => Number.isFinite(n)).map((n) => Math.round(n))
  if (fwd.length < 2) return
  const back = [...fwd].reverse()
  const hops = fwd.length - 1
  const leg = Math.max(500, Math.min(Math.round(durationMs / hops), 20000))
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  const gen = moveGeneration
  void (async () => {
    try {
      const director = await getDirector(host)
      if (!director) return
      const cam = director.cam
      setSweepRunning(true)
      cam.triggerPreset(fwd[0])
      logger.info(`Camera loop: [${fwd.join('→')}] ping-pong forever (leg ${leg}ms)`)
      // Endless ping-pong; every hop re-checks the abort generation.
      for (let dir = 0; ; dir = 1 - dir) {
        const path = dir === 0 ? fwd : back
        for (let i = 1; i < path.length; i++) {
          await sleep(leg)
          if (gen !== moveGeneration) {
            logger.info('Camera loop: stopped')
            return
          }
          cam.triggerPreset(path[i])
        }
      }
    } catch (err) {
      logger.error('startSweepLoop failed:', err)
    } finally {
      setSweepRunning(false)
    }
  })()
}

export function sweepBetweenPresets(fromId: number, toId: number, durationMs: number, waypoints?: number[]): void {
  // With operator-set intermediate WAYPOINTS → a multi-hop GLIDE (native recalls,
  // evenly paced). Without → the original native A → settle → B move (unchanged for
  // every existing caller: voice "sweep A to B", deck Audience/Stage Sweep).
  if (waypoints && waypoints.length > 0) {
    sweepWaypoints([fromId, ...waypoints, toId], durationMs)
    return
  }
  const host = resolveCameraHost()
  if (!host) return
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  void (async () => {
    try {
      const director = await getDirector(host)
      if (!director) return
      const cam = director.cam
      // NATIVE recall-A → recall-B. The old open-loop gimbalVelocityXY glide drifted
      // in tilt (the pan-tilt head couples pitch onto the yaw platform) and jerked at
      // the end. The firmware's own preset-recall trajectory is coordinated + smooth
      // and handles the pitch/roll difference between the two poses correctly. The
      // Tail 2 has no live pose read-back, so a closed-loop glide is impossible —
      // native recall is the reliable primitive. `durationMs` only sizes the settle
      // dwell on A so the move reads as A → B; recall speed itself is firmware-fixed.
      // A SLOW fixed-duration glide is a future feature (stepped transient presets).
      const settle = Math.max(800, Math.min(durationMs, 4000))
      const gen = moveGeneration
      setSweepRunning(true)
      cam.triggerPreset(fromId) // snap to the start position
      await sleep(settle)       // hold on A so the move reads as A → B
      if (gen !== moveGeneration) {
        logger.info(`Camera move: sweep ${fromId}->${toId} aborted (stop)`)
        return
      }
      cam.triggerPreset(toId)   // coordinated native recall to the end position
      logger.info(`Camera move: sweep ${fromId}->${toId} (native recall, settle ${settle}ms)`)
    } catch (err) {
      logger.error('sweepBetweenPresets failed:', err)
    } finally {
      setSweepRunning(false)
    }
  })()
}

/**
 * GLIDE sweep across an ORDERED list of REAL stored presets, evenly paced over
 * `durationMs`. Each hop is a NATIVE coordinated preset recall — the firmware
 * handles the pitch/yaw/roll coupling that wrecked the old open-loop velocity
 * glide — so a multi-waypoint path reads as a slow cinematic glide while staying
 * reliable on the Tail 2. SYNTHETIC interpolation between two presets is NOT
 * possible on this camera (no live-pose read-back, no absolute-angle command,
 * `/ptz/preset set` stores only the live pose), so the waypoints MUST be presets
 * the operator physically set. Needs ≥2 ids. Guarded / detached / no-op without a
 * host. Never throws.
 */
export function sweepWaypoints(ids: number[], durationMs: number): void {
  const host = resolveCameraHost()
  if (!host) return
  const path = (ids || []).filter((n) => Number.isFinite(n)).map((n) => Math.round(n))
  if (path.length < 2) return
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  // Even dwell per hop, clamped: a long path shouldn't crawl, a short one shouldn't
  // machine-gun recalls faster than the gimbal can travel between them.
  const hops = path.length - 1
  const leg = Math.max(500, Math.min(Math.round(durationMs / hops), 20000))
  void (async () => {
    try {
      const director = await getDirector(host)
      if (!director) return
      const cam = director.cam
      const gen = moveGeneration
      setSweepRunning(true)
      cam.triggerPreset(path[0])
      for (let i = 1; i < path.length; i++) {
        await sleep(leg)
        if (gen !== moveGeneration) {
          logger.info(`Camera move: glide sweep aborted at hop ${i}/${path.length - 1} (stop)`)
          return
        }
        cam.triggerPreset(path[i])
      }
      logger.info(`Camera move: glide sweep [${path.join('→')}] (leg ${leg}ms, ${durationMs}ms total)`)
    } catch (err) {
      logger.error('sweepWaypoints failed:', err)
    } finally {
      setSweepRunning(false)
    }
  })()
}

// Per-host slow-zoom guard set (a second press on the SAME camera cancels). Keyed
// by host so two cameras can each run an independent slow push (multi-PTZ).
const slowZoomActiveHosts = new Set<string>()
// Camera-native zoom speed for the slow push. LOW = slow, smooth cinematic ramp
// ("creeps"). Client-side stepping stuttered; the camera's own speed param is the
// smooth primitive (REST /ptz/zoom {ratio,speed}). Tune 1-3 for slower/faster.
const SLOW_ZOOM_SPEED = 2

/**
 * Slow optical-zoom PUSH on `host` from the CURRENT zoom toward a tele target
 * (current × `factor`, clamped ≤12 for IN / ≥1 for OUT). Issues ONE native
 * `zoomToRatio(target, lowSpeed)` — the camera eases there smoothly on its own
 * ramp. Does NOT touch AI workmode. A second call on the same host CANCELS.
 * `durationMs` only sizes the active-guard window.
 */
function slowZoomPushHost(host: string, durationMs: number, factor: number): void {
  void (async () => {
    try {
      const director = await getDirector(host)
      if (!director) return
      const cam = director.cam
      if (slowZoomActiveHosts.has(host)) {
        // Second press = cancel: camera-native stop (retarget current ratio).
        slowZoomActiveHosts.delete(host)
        await cam.stopZoom()
        logger.info('Camera slow-zoom push canceled')
        return
      }
      const info = (await cam.getZoomInfo()) as { ratio?: number } | undefined
      const start = info && typeof info.ratio === 'number' ? info.ratio : 1.0
      // factor > 1 → push in (toward tele); factor < 1 → pull out (toward wide).
      const target = factor >= 1 ? Math.min(12, Math.max(1, start * factor)) : Math.max(1, start * factor)
      slowZoomActiveHosts.add(host)
      cam.zoomToRatio(target, SLOW_ZOOM_SPEED) // single smooth native ramp
      setTimeout(() => slowZoomActiveHosts.delete(host), Math.max(1000, durationMs))
      logger.info(`Camera slow-zoom ${factor >= 1 ? 'push' : 'pull'} ${start.toFixed(1)}->${target.toFixed(1)} speed ${SLOW_ZOOM_SPEED}`)
    } catch (err) {
      slowZoomActiveHosts.delete(host)
      logger.error('slowZoomPushHost failed:', err)
    }
  })()
}

/** Slow push on the ACTIVE camera (voice / deck) — delegates to the per-camera path. */
export function slowZoomPush(durationMs = 10000, factor = 1.5): void {
  slowZoomPushFor(getActiveCameraId(), durationMs, factor)
}

/**
 * Halt ALL active camera motion on the active camera: cancel an in-flight slow
 * push (clears the guard + native zoom stop), stop any velocity zoom ramp, and
 * stop gimbal velocity. Best-effort against an in-flight native preset recall
 * (firmware trajectories have no abort). Backs the voice "stop" verb. No-op
 * without a host.
 */
/** Halt all motion on the ACTIVE camera — delegates to the per-camera path. */
export function stopAllCameraMotion(): void {
  stopAllCameraMotionFor(getActiveCameraId())
}

// ── Shot recorder command sink + per-camera primitives (multi-PTZ / Xbox) ─────
// A recorder can subscribe to every pose-affecting command via setCameraCommandSink;
// it timestamps them to capture a "move" and replays them open-loop. Replay re-emits
// through these same primitives, so a guard suppresses re-recording during replay.

/** A pose-affecting command, as seen by the recorder. */
export type RecordedCmdKind =
  | 'gimbal' | 'gimbalStop' | 'zoom' | 'zoomStop'
  | 'slowPush' | 'slowPull' | 'recall' | 'home' | 'stop'
export interface RecordedCmd {
  camera: CameraId
  kind: RecordedCmdKind
  args?: Record<string, number | string>
}
type CommandSink = (cmd: RecordedCmd) => void

let commandSink: CommandSink | null = null
let suppressSink = false // true while a recorder REPLAYS (so replay isn't re-recorded)

/** Subscribe to pose-affecting commands (the shot recorder). null = unsubscribe. */
export function setCameraCommandSink(sink: CommandSink | null): void {
  commandSink = sink
}
/** Temporarily mute the sink (used by the recorder around its own replay). */
export function setCommandSinkSuppressed(on: boolean): void {
  suppressSink = on
}
function notifyCommandSink(camera: CameraId, kind: RecordedCmdKind, args?: Record<string, number | string>): void {
  if (commandSink && !suppressSink) {
    try {
      commandSink({ camera, kind, args })
    } catch (err) {
      logger.warn(`command sink threw: ${err instanceof Error ? err.message : err}`)
    }
  }
}

/** Run `fn` against a SPECIFIC camera's HAL (by id), detached + guarded. */
function withCamFor(id: CameraId, label: string, fn: (cam: CameraHal) => void): void {
  try {
    const host = resolveCameraHostFor(id)
    if (!host) return // that camera isn't configured — no-op
    void (async () => {
      try {
        const director = await getDirector(host)
        if (!director) return
        fn(director.cam)
        if (!QUIET_CAM_LABELS.has(label)) logger.info(`Camera${id} cmd: ${label}`)
      } catch (err) {
        logger.error(`Camera${id} ${label} failed:`, err)
      }
    })()
  } catch (err) {
    logger.error(`Camera${id} ${label} guard failed:`, err)
  }
}

/** Per-camera 2D gimbal velocity / stop (Xbox left=cam1, right=cam2). */
export function nudgeCameraXYFor(id: CameraId, yaw: number, pitch: number, stop = false): void {
  withCamFor(id, 'nudge-xy', (cam) => {
    if (stop) cam.gimbalStopAll()
    else cam.gimbalVelocityXY(yaw, pitch)
  })
  notifyCommandSink(id, stop ? 'gimbalStop' : 'gimbal', stop ? undefined : { yaw, pitch })
}

/** Per-camera hold-to-zoom velocity / stop. */
export function zoomCameraVelocityFor(id: CameraId, dir: 'in' | 'out', speed: number, stop = false): void {
  withCamFor(id, 'zoom-velocity', (cam) => {
    if (stop) void cam.stopZoom()
    else cam.zoomVelocity(dir, speed)
  })
  notifyCommandSink(id, stop ? 'zoomStop' : 'zoom', stop ? undefined : { dir, speed })
}

/** Per-camera slow optical push (factor>1) or pull (factor<1). */
export function slowZoomPushFor(id: CameraId, durationMs: number, factor: number): void {
  const host = resolveCameraHostFor(id)
  if (!host) return
  slowZoomPushHost(host, durationMs, factor)
  notifyCommandSink(id, factor >= 1 ? 'slowPush' : 'slowPull', { ms: durationMs, factor })
}

/** Per-camera recall of a stored preset slot. */
export function recallCameraPresetFor(id: CameraId, n: number): void {
  withCamFor(id, 'recall-preset', (cam) => cam.triggerPreset(n))
  notifyCommandSink(id, 'recall', { n })
  noteRecall(id, n)
}

/** Per-camera halt-all (cancel slow push + stop zoom + stop gimbal). */
export function stopAllCameraMotionFor(id: CameraId): void {
  const host = resolveCameraHostFor(id)
  if (host) slowZoomActiveHosts.delete(host)
  withCamFor(id, 'stop-all', (cam) => {
    void cam.stopZoom()
    cam.gimbalStopAll()
  })
  notifyCommandSink(id, 'stop')
}

/** Store the current pose as preset id (with optional name). */
export function saveCameraPreset(id: number, name?: string): void {
  withCam('save-preset', (cam) => cam.setPreset(id, name))
}

/** Per-camera store of the current pose as preset id. */
export function saveCameraPresetFor(id: CameraId, n: number, name?: string): void {
  withCamFor(id, 'save-preset', (cam) => cam.setPreset(n, name))
}

// Scratch preset slot used to read the live pose: the Tail 2 has no live pan/tilt GET, but saving
// the current pose to a preset and reading the preset list back works mid-move without disturbing it
// (measured on DART 2026-10-30: recall 202→201 read back every ~230 ms, landed exactly on 201).
const POSE_SCRATCH_SLOT = 199

/**
 * Resolve once camera `id` has arrived at stored preset `slot` (pan/tilt within 0.3°, zoom within
 * 0.05×, two reads in a row), or after `timeoutMs`. Returns the ms waited. Never throws.
 */
export async function waitForPresetPose(id: CameraId, slot: number, timeoutMs = 10000): Promise<number> {
  const t0 = Date.now()
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  try {
    const host = resolveCameraHostFor(id)
    const director = host ? await getDirector(host) : null
    if (!director) return 0
    const cam = director.cam
    type Pose = { id: number; yaw: number; pitch: number; ratio: number }
    const list = async (): Promise<Pose[]> => {
      const r = (await cam.getGimbalPos()) as { presetList?: Pose[]; presetlist?: Pose[] } | undefined
      return r?.presetList ?? r?.presetlist ?? []
    }
    const target = (await list()).find((p) => p.id === slot)
    if (!target) { await sleep(1500); return Date.now() - t0 } // can't read it — old fixed wait
    let hits = 0
    while (Date.now() - t0 < timeoutMs) {
      cam.setPreset(POSE_SCRATCH_SLOT, '')
      await sleep(150)
      const p = (await list()).find((q) => q.id === POSE_SCRATCH_SLOT)
      const there = !!p && Math.abs(p.yaw - target.yaw) <= 0.3 && Math.abs(p.pitch - target.pitch) <= 0.3 && Math.abs(p.ratio - target.ratio) <= 0.05
      hits = there ? hits + 1 : 0
      if (hits >= 2) return Date.now() - t0
    }
    logger.warn(`waitForPresetPose: camera ${id} not at preset ${slot} after ${timeoutMs} ms — starting anyway`)
  } catch (err) {
    logger.error('waitForPresetPose failed:', err)
  }
  return Date.now() - t0
}

/** Delete stored preset id. */
export function deleteCameraPreset(id: number): void {
  withCam('delete-preset', (cam) => cam.deletePreset(id))
}

function writePanelTracking(path: 'ai/workmode' | 'ai/trackspeed', body: object,
  target: CameraId = TRACKING_CAMERA): void {
  void queueTracking(path, false, target, (url) => writeTrackingSetting(url, body, 'The Tail 2 rejected the tracking setting.'))
    .catch((error) => logger.warn('Camera tracking change failed:', error))
}

/** Set the OBSBOT tracking-speed mode (0–5). */
export function setCameraTrackingSpeed(mode: number): void {
  const choice = TRACKING_SPEED_CHOICES[mode]
  if (choice) writePanelTracking('ai/trackspeed', { speed: choice.value })
}

/** Tracking / framing / zoom controls (the live "OBSBOT Center replacement" suite). */
export type CameraControl =
  | { kind: 'trackingSpeed'; mode: number }
  | { kind: 'aiMode'; mode: 0 | 1 }
  | { kind: 'autoZoom'; aiMode: 0 | 1; tier: number }
  | { kind: 'onlyMe'; on: boolean }
  | { kind: 'zoomLevel'; level: number }
  | { kind: 'record'; on: boolean }

export function setCameraControl(c: CameraControl): void {
  if (c.kind === 'trackingSpeed') return setCameraTrackingSpeed(c.mode)
  if (c.kind === 'aiMode') {
    return writePanelTracking('ai/workmode', { mode: c.mode === 1 ? 'humanTrackingGroupMode' : 'humanTrackingSingleMode' })
  }
  withCam(`ctrl:${c.kind}`, (cam) => {
    switch (c.kind) {
      case 'autoZoom': cam.setAutoZoom(c.aiMode, c.tier); break
      case 'onlyMe': cam.setOnlyMe(c.on); break
      case 'zoomLevel': cam.setZoom(c.level); break
      case 'record': cam.setRecording(c.on); break
    }
  })
}

/** Apply a manual image control (white balance / exposure / focus) from the operator panel. */
export function setCameraImageControl(c: CameraImageControl): void {
  withCam(`image:${c.kind}`, (cam) => {
    switch (c.kind) {
      case 'exposureMode': cam.setExposureMode(c.mode); break
      case 'evBias': cam.setEvBias(c.ev); break
      case 'iso': cam.setManualIso(c.iso); break
      case 'shutter': cam.setManualShutter(c.shutter); break
      case 'whiteBalance': cam.setWhiteBalance(c.mode, c.temperature); break
      case 'afMode': cam.setAfMode(c.mode); break
      case 'manualFocus': cam.setManualFocus(c.position); break
    }
  })
}

/**
 * 2D joystick gimbal velocity (BOTH axes in one command) or a crisp two-axis
 * stop. THIS is the high-rate (~10Hz) path the on-screen joystick + gamepad
 * drive — not the single-axis nudgeCamera above. Signed velocities, clamped by
 * the HAL to ±178. yaw>0 = right, pitch>0 = up. No-op when inactive.
 *
 * The handler that calls this fires it detached and does NOT await camera I/O,
 * so the ~10Hz invoke loop stays cheap.
 */
export function nudgeCameraXY(yaw: number, pitch: number, stop = false): void {
  nudgeCameraXYFor(getActiveCameraId(), yaw, pitch, stop)
}

/** Hold-to-zoom velocity toward a rail, or stop the zoom ramp (active camera). */
export function zoomCameraVelocity(dir: 'in' | 'out', speed: number, stop = false): void {
  zoomCameraVelocityFor(getActiveCameraId(), dir, speed, stop)
}

/** Master AI tracking on/off (used by the auto/manual interlock + toggle). */
export function setCameraAiEnable(on: boolean): void {
  writePanelTracking('ai/workmode', { mode: on ? 'humanTrackingSingleMode' : 'none' })
}

/** Per-camera AI tracking on/off. Backs the dual-Xbox interlock: deflecting a
 *  stick disables THAT camera's AI (not just the active one), so a manual drive
 *  on camera 2 isn't fought by its tracker. */
export function setCameraAiEnableFor(id: CameraId, on: boolean): void {
  if (on && id !== TRACKING_CAMERA) return
  writePanelTracking('ai/workmode', { mode: on ? 'humanTrackingSingleMode' : 'none' }, id)
}

// ── Routine cadence: operator self-heal + lifecycle hooks ─────────────────────
// These drive the RoutineCadence state machine directly (not the HAL). All no-op
// when the camera feature/director isn't built yet. Detached + guarded.

/** Run `fn` against the connected cadence, detached + guarded. No-op when inactive. */
function withCadence(label: string, fn: (c: RoutineCadence) => void): void {
  try {
    // Cadence self-heal acts on the PROGRAM camera (camera 1), the auto-tracking cam.
    const host = resolveProgramCameraHost()
    if (!host) return // feature OFF — complete no-op
    void (async () => {
      try {
        await getDirector(host) // ensures the cadence is built
        const cadence = getCadence(host)
        if (!cadence) return
        fn(cadence)
        logger.info(`Camera cadence cmd: ${label} (state=${cadence.current})`)
      } catch (err) {
        logger.error(`Camera cadence ${label} failed:`, err)
      }
    })()
  } catch (err) {
    logger.error(`${label} cadence guard failed:`, err)
  }
}

/**
 * SELF-HEAL: re-arm GROUP AI now (operator pressed "re-arm Auto", or a workmode poll
 * saw the camera revert to `none`). Re-enters AUTO_HOLD directly — group/multi AI,
 * full-body AutoZoom, onlyMe OFF — so the operator never has to manually re-press
 * Auto after the camera drops its subject. See RoutineCadence.reArmGroupAi.
 */
export function reArmCameraGroupAi(): void {
  withCadence('reArmGroupAi', (c) => c.reArmGroupAi())
}

/**
 * Subject-lost signal in. The cadence arms a grace timer (SUBJECT_LOST_MS) and, if
 * the lost state persists, falls back to IDLE_WIDE (static wide). SIGNAL SOURCE is
 * BENCH-TBD: the intended trigger is a GET /ai/workmode poll seeing `none`. No
 * hardware readback wired yet — see RoutineCadence.onSubjectLost TODO.
 */
export function notifyCameraSubjectLost(): void {
  withCadence('onSubjectLost', (c) => c.onSubjectLost())
}

/** Subject-present signal in. Cancels the lost grace timer; self-heals back to AUTO_HOLD if we'd drifted to IDLE_WIDE. */
export function notifyCameraSubjectPresent(): void {
  withCadence('onSubjectPresent', (c) => c.onSubjectPresent())
}

/**
 * Wider/Tighter framing nudge for AUTO_HOLD. Steps the GROUP AutoZoom tier on the HAL
 * (multi mode), NEVER tighter than full body (tier 5, the recital floor). 'wider'
 * opens toward the long-shot tiers (6, 7); 'tighter' steps back toward 5. This drives
 * the SAME AutoZoom channel the cadence hands off to, so it rides on top of tracking.
 */
let groupFramingTier = 5 // current AUTO_HOLD AutoZoom tier (5=fullBody floor … 7=widest)
export function nudgeCameraFraming(dir: 'wider' | 'tighter'): void {
  withCam('framing-nudge', (cam) => {
    const next = dir === 'wider' ? groupFramingTier + 1 : groupFramingTier - 1
    groupFramingTier = Math.max(5, Math.min(7, next)) // clamp [fullBody floor … widest]
    cam.setAutoZoom(1, groupFramingTier) // multi-mode AutoZoom tier
  })
}

/**
 * Live camera state for the panel status readout. Awaits the RestCamera's real
 * GET read-backs (getGimbalPos/getZoomInfo) and NEVER throws — always resolves a
 * result object. Returns `reachable: false` when the feature is off or the
 * camera can't be reached.
 *
 * HAL note: RestCamera.getGimbalPos() returns the stored PRESET list (`{ presetlist }`),
 * NOT the instantaneous live pan/tilt — the OBSBOT SDK has no live-pose GET. So
 * `gimbal` is best-effort and may be absent; `zoom` reads the live ratio.
 */
export interface CameraStateResult {
  ok: boolean
  reachable: boolean
  gimbal?: { pan: number; tilt: number }
  zoom?: number
  error?: string
}

export async function getCameraState(): Promise<CameraStateResult> {
  try {
    const host = resolveCameraHost()
    if (!host) return { ok: false, reachable: false, error: 'Camera feature is off' }
    const director = await getDirector(host)
    if (!director) return { ok: false, reachable: false, error: 'Could not connect to camera' }

    const result: CameraStateResult = { ok: true, reachable: true }

    // Zoom — live ratio. RestCamera returns { ratio } (abstract), guard the shape.
    try {
      const zoomInfo = (await director.cam.getZoomInfo()) as { ratio?: number } | undefined
      if (zoomInfo && typeof zoomInfo.ratio === 'number') result.zoom = zoomInfo.ratio
    } catch (err) {
      logger.warn(`getCameraState zoom read failed: ${err instanceof Error ? err.message : String(err)}`)
    }

    // Gimbal — best-effort. The SDK returns the preset list, not live pose; if a
    // pan/tilt pair surfaces (future HAL), pass it through. Otherwise omit.
    try {
      const pos = (await director.cam.getGimbalPos()) as
        | { pan?: number; tilt?: number; pitch?: number; yaw?: number }
        | undefined
      if (pos && typeof pos === 'object') {
        const pan = typeof pos.pan === 'number' ? pos.pan : typeof pos.yaw === 'number' ? pos.yaw : undefined
        const tilt = typeof pos.tilt === 'number' ? pos.tilt : typeof pos.pitch === 'number' ? pos.pitch : undefined
        if (typeof pan === 'number' && typeof tilt === 'number') result.gimbal = { pan, tilt }
      }
    } catch (err) {
      logger.warn(`getCameraState gimbal read failed: ${err instanceof Error ? err.message : String(err)}`)
    }

    return result
  } catch (err) {
    return { ok: false, reachable: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export interface CameraPresetIdsResult {
  ok: boolean
  reachable: boolean
  ids: number[]
  error?: string
}

/**
 * Read the set of preset slot ids ACTUALLY stored on a specific camera
 * (GET /ptz/preset → { presetlist:[{id,...}] }). Backs the VoicePanel verify
 * badge: a saved shot whose slot is absent here was deleted on the camera, so its
 * voice/deck recall would silently no-op. Per-camera (id 1|2). Never throws —
 * always resolves a result object.
 */
export async function getCameraPresetIds(id: CameraId): Promise<CameraPresetIdsResult> {
  try {
    const host = resolveCameraHostFor(id)
    if (!host) return { ok: false, reachable: false, ids: [], error: 'Camera not configured' }
    const director = await getDirector(host)
    if (!director) return { ok: false, reachable: false, ids: [], error: 'Could not connect to camera' }
    const raw = (await director.cam.getGimbalPos()) as { presetlist?: Array<{ id?: number }> } | undefined
    const ids: number[] = []
    if (raw && Array.isArray(raw.presetlist)) {
      for (const p of raw.presetlist) if (p && typeof p.id === 'number') ids.push(p.id)
    }
    return { ok: true, reachable: true, ids }
  } catch (err) {
    return { ok: false, reachable: false, ids: [], error: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * Persist the Auto-Mode opt-in and react to the change:
 *  - OFF → also go to Home (safety wide) so the camera doesn't sit AI-tracking.
 *  - ON  → ensure a Director exists / probe so the connection is warm.
 * Persists `cameraAutoMode`. Never throws.
 */
export async function setCameraAutoMode(on: boolean): Promise<CameraProbeResult | { ok: boolean }> {
  try {
    settings.set('cameraAutoMode', on)
    if (!on) {
      // Turning off — release the gimbal to the safe wide shot (if a host exists).
      goHomeViaCamera()
      return { ok: true }
    }
    // Turning on — warm the connection and report reachability.
    invalidateDirector()
    return await probeCameraConnection()
  } catch (err) {
    logger.error('setCameraAutoMode failed:', err)
    return { ok: false }
  }
}
