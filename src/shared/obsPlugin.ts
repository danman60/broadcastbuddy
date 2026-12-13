import type { StationCaptureSettings, StationCaptureStatus } from './stationCapture'

export const PRESET_HOLD_MS = 2_000
export type PresetGesture = 'hold' | 'cancel' | 'recall' | 'save'

export interface PresetFeedback {
  preset: number
  phase: 'holding' | 'saving' | 'saved' | 'failed'
  at: number
}

export interface DockEventAudience {
  eventId: string
  streams: { id: string; title: string; scheduledStart: string | null }[]
  selected: { id: string; status: string; chatEnabled: boolean; watchSlug: string | null }
  cloudflare: { live: boolean | null; viewers: number | null }
  checkedAt: string
  messages: { id: string; author: string; text: string; createdAt: string }[]
}

export interface CameraBatteryStatus {
  percent: number
  temperatureC?: number
  externalPower?: boolean
  charging?: boolean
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
