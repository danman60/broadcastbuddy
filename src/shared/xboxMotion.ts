export interface XboxMotionSpeeds {
  pan: number
  tilt: number
  zoom: number
}

export const XBOX_MOTION_LIMITS = {
  pan: { min: 1, max: 178 },
  tilt: { min: 1, max: 178 },
  zoom: { min: 1, max: 10 },
} as const

export const DEFAULT_XBOX_GIMBAL_SPEED = 30
export const DEFAULT_XBOX_ZOOM_SPEED = 4

function isSpeed(value: unknown, range: { min: number; max: number }): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= range.min && value <= range.max
}

export function isXboxMotionSpeeds(value: unknown): value is XboxMotionSpeeds {
  if (!value || typeof value !== 'object') return false
  const speeds = value as Partial<XboxMotionSpeeds>
  return isSpeed(speeds.pan, XBOX_MOTION_LIMITS.pan) &&
    isSpeed(speeds.tilt, XBOX_MOTION_LIMITS.tilt) &&
    isSpeed(speeds.zoom, XBOX_MOTION_LIMITS.zoom)
}

export function defaultXboxMotionSpeeds(gimbalSpeed: number | undefined): XboxMotionSpeeds {
  const speed = typeof gimbalSpeed === 'number' && Number.isFinite(gimbalSpeed)
    ? Math.min(XBOX_MOTION_LIMITS.pan.max, Math.max(XBOX_MOTION_LIMITS.pan.min, Math.round(gimbalSpeed)))
    : DEFAULT_XBOX_GIMBAL_SPEED
  return { pan: speed, tilt: speed, zoom: DEFAULT_XBOX_ZOOM_SPEED }
}
