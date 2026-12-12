import type { StationCaptureSettings, StationCaptureStatus } from './stationCapture'

export interface CameraBatteryStatus {
  percent: number
  temperatureC?: number
  externalPower?: boolean
  charging?: boolean
}

export interface StationCaptureClient {
  stationStatus(): Promise<{ config?: StationCaptureSettings; status: StationCaptureStatus }>
  stationConfigure(config: StationCaptureSettings): Promise<void>
  stationChooseFolder(): Promise<string | null>
  stationOpenFolder(): Promise<void>
  stationRetry(id: string): Promise<void>
  stationSavePhoto(id: string, frame: number): Promise<boolean>
}
