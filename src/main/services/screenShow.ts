import {
  ANIMATION_SOURCE, CAMERA_IDS, SCREEN_SCENE, recordScene,
  type CameraId, type ScreenChange, type ScreenStatus,
} from '../../shared/screenShow'
import * as obs from './obsConnection'
import * as settings from './settings'

type Item = { sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }
type Monitor = { monitorIndex: number; monitorName: string; monitorWidth: number; monitorHeight: number }

const items = async (sceneName: string): Promise<Item[]> =>
  (await obs.sendRequest('GetSceneItemList', { sceneName }) as { sceneItems: Item[] }).sceneItems

async function read() {
  if (!obs.isConnected()) throw new Error('OBS is not connected.')
  const { scenes, currentProgramSceneName: program } = await obs.sendRequest('GetSceneList') as {
    scenes: { sceneName: string }[]; currentProgramSceneName: string
  }
  const names = new Set(scenes.map((scene) => scene.sceneName))
  if (!names.has(SCREEN_SCENE)) return null
  const screen = await items(SCREEN_SCENE)
  const animation = screen.find((item) => item.sourceName === ANIMATION_SOURCE)
  if (!animation) throw new Error(`The SCREEN scene has no “${ANIMATION_SOURCE}” source.`)

  const cameras: { id: CameraId; sources: Set<string> }[] = []
  for (const id of CAMERA_IDS) {
    if (names.has(recordScene(id))) cameras.push({ id, sources: new Set((await items(recordScene(id))).map((item) => item.sourceName)) })
  }
  return { program, animation, cameras }
}

/** null: this OBS scene collection has no SCREEN scene, so there is nothing to control. */
export async function screenStatus(): Promise<ScreenStatus | null> {
  const found = await read()
  if (!found) return null
  const { program, animation } = found
  // A "Show Cam n" source is fed only when camera n has an address. Without one it is black, not a camera:
  // no button for it, and recording it raises the dock's "not a camera" warning.
  const cameras = found.cameras.filter(({ id, sources }) =>
    !sources.has(`Show Cam ${id}`) || Boolean(settings.get(id === 3 ? 'cameraHost3' : 'cameraHost2')))
  const [{ videoShowing }, { monitors }] = await Promise.all([
    obs.sendRequest('GetSourceActive', { sourceName: SCREEN_SCENE }) as Promise<{ videoShowing: boolean }>,
    obs.sendRequest('GetMonitorList') as Promise<{ monitors: Monitor[] }>,
  ])
  return {
    showing: animation.sceneItemEnabled ? 'animation' : 'camera',
    recordCamera: cameras.find(({ id }) => recordScene(id) === program)?.id ?? null,
    program,
    cameras: cameras.map(({ id }) => id),
    projectorOpen: videoShowing && program !== SCREEN_SCENE,
    monitors: monitors.map((m) => ({ index: m.monitorIndex, name: m.monitorName, width: m.monitorWidth, height: m.monitorHeight })),
  }
}

const missing = 'This OBS scene collection has no SCREEN scene.'

async function apply(change: ScreenChange): Promise<ScreenStatus> {
  if (change.camera !== undefined) {
    await obs.sendRequest('SetCurrentProgramScene', { sceneName: recordScene(change.camera) })
  }
  // The flip hides or shows the animation and nothing else: what is under it is the operator's.
  if (change.flip) {
    const found = await read()
    if (!found) throw new Error(missing)
    const { sceneItemId, sceneItemEnabled } = found.animation
    await obs.sendRequest('SetSceneItemEnabled', { sceneName: SCREEN_SCENE, sceneItemId, sceneItemEnabled: !sceneItemEnabled })
  }
  if (change.projectorMonitor !== undefined) {
    const { monitors } = await obs.sendRequest('GetMonitorList') as { monitors: Monitor[] }
    // Never fall back to another display: a projector on the operator's own screen hides the controls.
    if (!monitors.some((m) => m.monitorIndex === change.projectorMonitor)) throw new Error('That screen is not connected.')
    await obs.sendRequest('OpenSourceProjector', { sourceName: SCREEN_SCENE, monitorIndex: change.projectorMonitor })
  }
  const status = await screenStatus()
  if (!status) throw new Error(missing)
  return status
}

// One change at a time: two fast presses must not interleave their reads and writes.
let queue: Promise<unknown> = Promise.resolve()

export function changeScreen(change: ScreenChange): Promise<ScreenStatus> {
  const operation = queue.then(() => apply(change))
  queue = operation.catch(() => undefined)
  return operation
}
