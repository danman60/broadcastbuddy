import type { StationCaptureSettings, StationCaptureStatus } from './stationCapture'

export const PRESET_HOLD_MS = 2_000
export type PresetGesture = 'hold' | 'cancel' | 'recall' | 'save'

export interface PresetFeedback {
  camera?: 1 | 2 // set when the gamepad drives both cameras; otherwise the panel's camera
  preset: number
  phase: 'holding' | 'saving' | 'saved' | 'failed'
  at: number
}

export interface DockEventAudience {
  eventId: string
  streams: { id: string; title: string; scheduledStart: string | null }[]
  selected: { id: string; status: string; chatEnabled: boolean; watchSlug: string | null }
  cloudflare: { live: boolean | null; viewers: number | null }
  destination?: 'match' | 'mismatch' | null
  obs?: { streaming: boolean; reconnecting: boolean } | null
  checkedAt: string
  messages: { id: string; author: string; text: string; createdAt: string }[]
}

export const STREAM_PRESETS = [
  { id: 'full', label: 'Full', resolution: '1080p', bitrate: 9000 },
  { id: 'slim', label: 'Slim', resolution: '720p', bitrate: 4000 },
] as const

export type StreamPreset = (typeof STREAM_PRESETS)[number]['id']

export interface StreamPresetStatus {
  mode: StreamPreset | 'custom'
  resolution: string
  bitrate: number
  locked: boolean
  profileRevision: number
}

export interface CameraBatteryStatus {
  percent: number
  temperatureC?: number
  externalPower?: boolean
  charging?: boolean
}

export const TRACKING_MODE_CHOICES = [
  { value: 'none', label: 'Off' },
  { value: 'humanTrackingSingleMode', label: 'Single' },
  { value: 'humanTrackingGroupMode', label: 'Group' },
] as const

export type TrackingMode = (typeof TRACKING_MODE_CHOICES)[number]['value']
export type HumanTrackingMode = Exclude<TrackingMode, 'none'>
export type CameraTrackingMode = TrackingMode | 'animalTrackingNormal' | 'animalTrackingCloseUp' |
  'objectTrackingNormal' | 'objectTrackingCloseUp' | 'objectTracking'

export function isTrackingMode(value: unknown): value is TrackingMode {
  return TRACKING_MODE_CHOICES.some((choice) => choice.value === value)
}

export function isCameraTrackingMode(value: unknown): value is CameraTrackingMode {
  return isTrackingMode(value) || value === 'animalTrackingNormal' || value === 'animalTrackingCloseUp' ||
    value === 'objectTrackingNormal' || value === 'objectTrackingCloseUp' || value === 'objectTracking'
}

export const TRACKING_SPEED_CHOICES = [
  { value: 'superLazy', label: 'Super Lazy' },
  { value: 'lazy', label: 'Lazy' },
  { value: 'slow', label: 'Slow' },
  { value: 'fast', label: 'Fast' },
  { value: 'crazy', label: 'Crazy' },
  { value: 'customized', label: 'Custom' },
] as const

export type TrackingSpeedName = (typeof TRACKING_SPEED_CHOICES)[number]['value']
export type TrackingSpeed = { speed: Exclude<TrackingSpeedName, 'customized'> } |
  { speed: 'customized'; horizontalSpeed: number; verticalSpeed: number }

export function isTrackingSpeed(value: unknown): value is TrackingSpeed {
  if (!value || typeof value !== 'object') return false
  const { speed, horizontalSpeed, verticalSpeed } = value as Record<string, unknown>
  return TRACKING_SPEED_CHOICES.some((choice) => choice.value === speed) && (speed !== 'customized' ||
    [horizontalSpeed, verticalSpeed].every((axis) => typeof axis === 'number' && Number.isInteger(axis) && axis >= 0 && axis <= 10))
}

export const TRACKING_ZOOM_CHOICES = [
  { value: 'normal', label: 'Fixed zoom' },
  { value: 'fullBody', label: 'Full body' },
  { value: 'P16', label: 'Wide' },
  { value: 'P24', label: 'Widest' },
] as const

export type TrackingZoom = (typeof TRACKING_ZOOM_CHOICES)[number]['value']

export function isTrackingZoom(value: unknown): value is TrackingZoom {
  return TRACKING_ZOOM_CHOICES.some((choice) => choice.value === value)
}

export interface StationCaptureClient {
  stationStatus(): Promise<{ config?: StationCaptureSettings; status: StationCaptureStatus }>
  stationConfigure(config: StationCaptureSettings): Promise<void>
  stationChooseFolder(): Promise<string | null>
  stationOpenFolder(): Promise<void>
  stationRetry(id: string): Promise<void>
  stationSavePhoto(id: string, frame: number): Promise<boolean>
}
