import { selectedCameraSdkUrl } from './cameraDirector'
import * as obs from './obsConnection'
import { PACED_SOURCE_KIND } from './stationMedia'

const volumePath = 'audio/input/volume'
const legacyNames = ['BroadcastBuddy Tail 2', 'Tail 2 Mic — Direct']
let meter: { levels: obs.AudioInputLevel[]; at: number } | undefined
let discovery: { port: number; expires: number; names: Promise<string[]> } | undefined

obs.setOnAudioLevels((levels) => { meter = { levels, at: Date.now() } })
obs.onDisconnected(() => { meter = undefined; discovery = undefined })

function cameraInputNames(port: number): Promise<string[]> {
  if (discovery?.port === port && discovery.expires > Date.now()) return discovery.names
  const names = obs.sendRequest('GetInputList').then((reply) => {
    const { inputs } = reply as { inputs: { inputName: string; inputKind: string }[] }
    return inputs.filter(({ inputName, inputKind }) => inputKind === PACED_SOURCE_KIND ||
      (inputKind === 'ffmpeg_source' && legacyNames.includes(inputName))).map(({ inputName }) => inputName)
  }).catch(() => [])
  discovery = { port, names, expires: Date.now() + 4_000 }
  return names
}

export async function dockCameraPeak(port: number): Promise<number | null> {
  if (!port || !obs.isConnectedTo('127.0.0.1', port)) return null
  const names = await cameraInputNames(port)
  if (!meter || Date.now() - meter.at > 750 || !obs.isConnectedTo('127.0.0.1', port)) return null
  const peaks = meter.levels.filter(({ inputName }) => names.includes(inputName)).flatMap(({ levels }) => levels)
  if (peaks.length === 0) return null
  return Math.max(0, ...peaks)
}

function isVolume(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
}

let pendingVolume = Promise.resolve()

export function dockCameraVolume(value?: unknown): Promise<number> {
  if (value !== undefined && !isVolume(value)) return Promise.reject(new Error('Choose a mic volume from 0 to 100.'))
  const url = selectedCameraSdkUrl(volumePath)
  if (!url) return Promise.reject(new Error('Connect the Tail 2 to read mic volume.'))
  const operation = pendingVolume.then(async () => {
    const error = value === undefined ? 'Tail 2 mic volume is unavailable.' : 'The Tail 2 did not confirm mic volume.'
    try {
      if (url !== selectedCameraSdkUrl(volumePath)) throw new Error(error)
      const options = { redirect: 'error' as const, signal: AbortSignal.timeout(1_500) }
      if (value !== undefined) {
        const write = await fetch(url, { ...options, method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ volume: value }) })
        if (!write.ok) throw new Error(error)
        const text = await write.text()
        if (text && (JSON.parse(text).code ?? 200) !== 200) throw new Error(error)
      }
      const read = await fetch(url, { ...options, signal: AbortSignal.timeout(1_500) })
      if (!read.ok) throw new Error(error)
      const { volume } = await read.json() as { volume?: unknown }
      if (url !== selectedCameraSdkUrl(volumePath) || !isVolume(volume) || (value !== undefined && value !== volume)) {
        throw new Error(error)
      }
      return volume
    } catch {
      throw new Error(error)
    }
  })
  pendingVolume = operation.then(() => undefined, () => undefined)
  return operation
}
