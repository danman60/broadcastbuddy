export const BROWSE_FPS = 60

export interface StationCaptureSettings {
  enabled: boolean
  rtspUrl: string
  udpPort: number
  folder: string
}

export const DEFAULT_STATION_CAPTURE: StationCaptureSettings = {
  enabled: false,
  rtspUrl: 'rtsp://192.168.88.10/stream1',
  udpPort: 5000,
  folder: '',
}

export interface FlipBook {
  id: string
  startedAt: number
  obsRecording: string
  state: 'deferred' | 'processing' | 'ready' | 'failed'
  frames?: number
  error?: string
  captureNotice?: string
  retryable?: boolean
}

export type PhotoCaptureIndicator = 'off' | 'waiting' | 'armed' | 'saving' | 'processing' | 'low-storage' | 'interrupted'

export interface StationCaptureStatus {
  photoCapture: PhotoCaptureIndicator
  feed: 'off' | 'connecting' | 'live' | 'retrying' | 'low-storage'
  feedNotice?: string
  recording: boolean
  books: FlipBook[]
  directory: string
}
