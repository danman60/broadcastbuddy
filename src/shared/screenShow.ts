// Stage screen vs recording, both plain OBS scenes:
//   SCREEN       — shown only by a fullscreen projector: the animation over the camera items.
//   REC Cam n    — what OBS Program records: one camera, full frame.
export type CameraId = 1 | 2 | 3
export const CAMERA_IDS: readonly CameraId[] = [1, 2, 3]

export const SCREEN_SCENE = 'SCREEN'
export const ANIMATION_SOURCE = 'Screen Animation'
export const recordScene = (camera: CameraId): string => `REC Cam ${camera}`

export interface ScreenStatus {
  showing: 'animation' | 'camera'
  screenCamera: CameraId | null
  recordCamera: CameraId | null // null: Program is not one of the REC scenes
  program: string
  cameras: CameraId[]
  projectorOpen: boolean
  monitors: { index: number; name: string; width: number; height: number }[]
}

export interface ScreenChange {
  flip?: true
  screenCamera?: CameraId
  recordCamera?: CameraId
  projectorMonitor?: number // index from ScreenStatus.monitors
}

export function isScreenChange(value: unknown): value is ScreenChange {
  if (!value || typeof value !== 'object') return false
  const { flip, screenCamera, recordCamera, projectorMonitor, ...rest } = value as Record<string, unknown>
  const camera = (id: unknown): boolean => id === undefined || CAMERA_IDS.includes(id as CameraId)
  return !Object.keys(rest).length && (flip === undefined || flip === true) && camera(screenCamera) &&
    camera(recordCamera) && (projectorMonitor === undefined || Number.isSafeInteger(projectorMonitor))
}
