import { setTimeout as delay } from 'node:timers/promises'
import { COLOR_FIELDS, COLOR_STYLES, EXPOSURE_COMPENSATION, EXPOSURE_METERING, EXPOSURE_MODES, SHUTTER_SPEEDS,
  WHITE_BALANCE_MODES, type Tail2ExposureCompensation, type Tail2Image } from '../../shared/tail2Image'
import { selectedCameraSdkUrl } from './cameraDirector'

const whiteBalance = 'whitebalance/config'
const styleMode = 'style/mode'
const exposureMode = 'exposure/mode'
const metering = 'exposure/auto/mode'
const compensation = 'exposure/auto/compensation'
const iso = 'exposure/manual/iso'
const shutter = 'exposure/manual/shuttertime'
type ImagePayload = Record<string, unknown>

function allowed<T extends string | number>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T)
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

async function request(base: string, endpoint: string, body?: string): Promise<ImagePayload> {
  const reply = await fetch(base + endpoint, {
    redirect: 'error', signal: AbortSignal.timeout(1500),
    ...(body === undefined ? {} : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }),
  })
  if (!reply.ok) throw new Error('Camera request failed')
  const text = await reply.text()
  const data = text ? JSON.parse(text) as ImagePayload : {}
  if (!data || typeof data !== 'object' || (typeof data.code === 'number' && data.code !== 200)) {
    throw new Error('Camera rejected the request')
  }
  return data
}

async function read(base: string): Promise<Tail2Image> {
  const [exposure, balance, color] = await Promise.all([
    request(base, exposureMode), request(base, whiteBalance), request(base, styleMode),
  ])
  if (!allowed(EXPOSURE_MODES, exposure.mode) || !allowed(WHITE_BALANCE_MODES, balance.mode) ||
      !integer(balance.temperature, 2000, 10000) || !allowed(COLOR_STYLES, color.mode) ||
      !COLOR_FIELDS.every((field) => integer(color[field], 0, 100))) throw new Error('Invalid image state')

  const image = { whiteBalance: { mode: balance.mode, temperature: balance.temperature }, color: color as Tail2Image['color'] }
  if (exposure.mode === 'auto') {
    const [priority, ev] = await Promise.all([request(base, metering), request(base, compensation)])
    if (!allowed(EXPOSURE_METERING, priority.mode) || !allowed(EXPOSURE_COMPENSATION, ev.evbias)) throw new Error('Invalid auto exposure state')
    return { ...image, exposure: { mode: 'auto', metering: priority.mode, ev: ev.evbias } }
  }
  const [sensitivity, duration] = await Promise.all([request(base, iso), request(base, shutter)])
  if (!integer(sensitivity.iso, 100, 6400) || typeof duration.shutter !== 'string' ||
      !/^1\/[1-9]\d{1,4}$/.test(duration.shutter)) throw new Error('Invalid manual exposure state')
  return { ...image, exposure: { mode: 'manual', iso: sensitivity.iso, shutter: duration.shutter } }
}

function imageWrite(change: ImagePayload, current: Tail2Image): { endpoint: string; payload: ImagePayload } {
  const { kind, value, field } = change
  switch (kind) {
    case 'exposure': if (allowed(EXPOSURE_MODES, value)) return { endpoint: exposureMode, payload: { mode: value } }; break
    case 'metering': if (current.exposure.mode === 'auto' && allowed(EXPOSURE_METERING, value)) return { endpoint: metering, payload: { mode: value } }; break
    case 'ev': if (current.exposure.mode === 'auto' && allowed(EXPOSURE_COMPENSATION, value)) return { endpoint: compensation, payload: { evbias: value } }; break
    case 'iso': if (current.exposure.mode === 'manual' && integer(value, 100, 6400)) return { endpoint: iso, payload: { iso: value } }; break
    case 'shutter': if (current.exposure.mode === 'manual' && allowed(SHUTTER_SPEEDS, value)) return { endpoint: shutter, payload: { shutter: value } }; break
    case 'whiteBalance': if (allowed(WHITE_BALANCE_MODES, value)) return { endpoint: whiteBalance, payload: { ...current.whiteBalance, mode: value } }; break
    case 'temperature': if (current.whiteBalance.mode === 'manual' && integer(value, 2000, 10000)) return { endpoint: whiteBalance, payload: { mode: 'manual', temperature: value } }; break
    case 'style': if (allowed(COLOR_STYLES, value)) return { endpoint: styleMode, payload: { ...current.color, mode: value } }; break
    case 'color': if (current.color.mode === 'manual' && allowed(COLOR_FIELDS, field) && integer(value, 0, 100)) return { endpoint: 'style/' + field, payload: { [field]: value } }; break
  }
  throw new Error('This setting is unavailable in the current image mode.')
}

function imageConfirmed(change: ImagePayload, image: Tail2Image): boolean {
  const { kind, value, field } = change
  const { exposure, whiteBalance: balance, color } = image
  switch (kind) {
    case 'exposure': return exposure.mode === value
    case 'metering': return exposure.mode === 'auto' && exposure.metering === value
    case 'ev': return exposure.mode === 'auto' && exposure.ev === value
    case 'iso': return exposure.mode === 'manual' && exposure.iso === value
    case 'shutter': return exposure.mode === 'manual' && exposure.shutter === value
    case 'whiteBalance': return balance.mode === value
    case 'temperature': return balance.mode === 'manual' && balance.temperature === value
    case 'style': return color.mode === value
    case 'color': return color.mode === 'manual' && allowed(COLOR_FIELDS, field) && color[field] === value
    default: return false
  }
}

let pending = Promise.resolve()

function queueCameraImage<T>(operation: (base: string, verifyCamera: () => void) => Promise<T>): Promise<T> {
  const base = selectedCameraSdkUrl('image/')
  if (!base) return Promise.reject(new Error('Connect the Tail 2 to adjust its image.'))

  const next = pending.then(async () => {
    const verifyCamera = () => {
      if (selectedCameraSdkUrl('image/') !== base) throw new Error('Camera changed. Reopen Image to read its settings.')
    }
    verifyCamera()
    return operation(base, verifyCamera)
  })
  pending = next.then(() => undefined, () => undefined)
  return next
}

async function confirmImageWrite<T>(base: string, verifyCamera: () => void, endpoint: string, body: string,
  readback: () => Promise<T>, confirm: (value: T) => boolean): Promise<T> {
  const error = 'The Tail 2 did not confirm the image change.'
  await request(base, endpoint, body).catch(() => { throw new Error(error) })
  for (const wait of [0, 160, 360]) {
    if (wait) await delay(wait)
    verifyCamera()
    const value = await readback().catch(() => null)
    verifyCamera()
    if (value !== null && confirm(value)) return value
  }
  throw new Error(error)
}

const compensationBody = (ev: number) => `{"evbias":${ev.toFixed(1)}}`

export function cameraExposureCompensation(ev?: unknown): Promise<Tail2ExposureCompensation> {
  return queueCameraImage(async (base, verifyCamera) => {
    async function readExposure(): Promise<Tail2ExposureCompensation> {
      const { mode } = await request(base, exposureMode)
      if (mode === 'manual') return { mode }
      if (mode === 'auto') {
        const { evbias } = await request(base, compensation)
        if (allowed(EXPOSURE_COMPENSATION, evbias)) return { mode, ev: evbias }
      }
      throw new Error('Could not read Tail 2 EV.')
    }

    const current = await readExposure()
    verifyCamera()
    if (ev === undefined) return current
    if (current.mode !== 'auto') throw new Error('EV requires Auto exposure.')
    if (!allowed(EXPOSURE_COMPENSATION, ev)) throw new Error('Choose a supported EV value.')
    if (current.ev === ev) return current
    return confirmImageWrite(base, verifyCamera, compensation, compensationBody(ev), readExposure,
      (value) => value.mode === 'auto' && value.ev === ev)
  })
}

export function cameraImage(change?: unknown): Promise<Tail2Image> {
  return queueCameraImage(async (base, verifyCamera) => {
    const current = await read(base).catch(() => { throw new Error('Could not read the Tail 2 image settings.') })
    verifyCamera()
    if (change === undefined) return current
    if (!change || typeof change !== 'object' || Array.isArray(change)) throw new Error('Choose a valid image setting.')
    const input = change as ImagePayload
    const { endpoint, payload } = imageWrite(input, current)
    const body = endpoint === compensation ? compensationBody(Number(payload.evbias)) : JSON.stringify(payload)
    return confirmImageWrite(base, verifyCamera, endpoint, body, () => read(base), (value) => imageConfirmed(input, value))
  })
}
