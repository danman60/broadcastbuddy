export const EXPOSURE_MODES = ['auto', 'manual'] as const
export const EXPOSURE_METERING = ['global', 'face'] as const
export const EXPOSURE_COMPENSATION = [-3, -2.7, -2.3, -2, -1.7, -1.3, -1, -.7, -.3, 0, .3, .7, 1, 1.3, 1.7, 2, 2.3, 2.7, 3] as const
export const SHUTTER_SPEEDS = ['1/60', '1/80', '1/100', '1/120', '1/160', '1/200', '1/240', '1/320', '1/400', '1/500', '1/640', '1/800', '1/1000', '1/1250', '1/1600', '1/2000', '1/2500', '1/3200', '1/5000', '1/6400'] as const
export const WHITE_BALANCE_MODES = ['auto', 'daylight', 'fluorescent', 'tungsten', 'cloudy', 'manual'] as const
export const COLOR_STYLES = ['standard', 'outdoor', 'pastel', 'manual'] as const
export const COLOR_FIELDS = ['brightness', 'contrast', 'saturation', 'hue', 'sharpness'] as const

export type ExposureMode = typeof EXPOSURE_MODES[number]
export type ExposureMetering = typeof EXPOSURE_METERING[number]
export type WhiteBalanceMode = typeof WHITE_BALANCE_MODES[number]
export type ColorStyle = typeof COLOR_STYLES[number]
export type ColorField = typeof COLOR_FIELDS[number]
export type Tail2ExposureCompensation = { mode: 'manual' } | { mode: 'auto'; ev: number }

export interface Tail2Image {
  exposure: { mode: 'auto'; metering: ExposureMetering; ev: number } | { mode: 'manual'; iso: number; shutter: string }
  whiteBalance: { mode: WhiteBalanceMode; temperature: number }
  color: { mode: ColorStyle } & Record<ColorField, number>
}

export type Tail2ImageChange =
  | { kind: 'exposure'; value: ExposureMode }
  | { kind: 'metering'; value: ExposureMetering }
  | { kind: 'ev' | 'iso' | 'temperature'; value: number }
  | { kind: 'shutter'; value: string }
  | { kind: 'whiteBalance'; value: WhiteBalanceMode }
  | { kind: 'style'; value: ColorStyle }
  | { kind: 'color'; field: ColorField; value: number }
