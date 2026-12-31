// Stage screen vs recording, both plain OBS scenes:
//   SCREEN       — shown only by a fullscreen projector: the animation over OBS's own main output (an NDI source).
//   REC Cam n    — what OBS Program records: one camera, full frame.
// So the camera in Program is both the recording and the live picture on the stage screen.
export type CameraId = 1 | 2 | 3
export const CAMERA_IDS: readonly CameraId[] = [1, 2, 3]

export const SCREEN_SCENE = 'SCREEN'
export const ANIMATION_SOURCE = 'Screen Animation'
export const recordScene = (camera: CameraId): string => `REC Cam ${camera}`

export interface ScreenStatus {
  showing: 'animation' | 'camera'
  recordCamera: CameraId | null // null: Program is not one of the REC scenes
  program: string
  cameras: CameraId[]
  projectorOpen: boolean
  monitors: { index: number; name: string; width: number; height: number }[]
}

export interface ScreenChange {
  flip?: true
  camera?: CameraId // on the screen and in the recording
  projectorMonitor?: number // index from ScreenStatus.monitors
}

export function isScreenChange(value: unknown): value is ScreenChange {
  if (!value || typeof value !== 'object') return false
  const { flip, camera, projectorMonitor, ...rest } = value as Record<string, unknown>
  return !Object.keys(rest).length && (flip === undefined || flip === true) &&
    (camera === undefined || CAMERA_IDS.includes(camera as CameraId)) && (projectorMonitor === undefined || Number.isSafeInteger(projectorMonitor))
}
