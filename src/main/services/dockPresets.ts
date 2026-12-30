import { PRESET_HOLD_MS, type PresetFeedback } from '../../shared/obsPlugin'
import { getActiveCameraId, recallCameraPresetFor, saveSelectedCameraPreset } from './cameraDirector'

type PresetInput = 'dock' | 'gamepad'
let state: (PresetFeedback & { input: PresetInput }) | null = null

export function getDockPresetFeedback(): PresetFeedback | null {
  if (!state) return null
  if (state.phase !== 'saving' && Date.now() - state.at > 4_000) state = null
  return state
}

export function cancelDockPresetHold(): void {
  if (state?.phase === 'holding') state = null
}

export async function dockPresetGesture(input: PresetInput, preset: unknown, gesture: unknown): Promise<void> {
  if (typeof preset !== 'number' || !Number.isInteger(preset) || preset < 1 || preset > (input === 'gamepad' ? 4 : 8)) {
    throw new Error('Choose a valid camera preset.')
  }
  const feedback = getDockPresetFeedback()
  const holding = state?.phase === 'holding'
  const ownHold = holding && state?.input === input && state.preset === preset
  if (feedback?.phase === 'saving' || (holding && !ownHold)) return
  switch (gesture) {
    case 'hold':
      if (!holding) state = { preset, input, phase: 'holding', at: Date.now() }
      return
    case 'cancel':
      if (ownHold) state = null
      return
    case 'recall':
      state = null
      recallCameraPresetFor(getActiveCameraId(), preset)
      return
    case 'save':
      if (!ownHold || !feedback || Date.now() - feedback.at < PRESET_HOLD_MS) return
      state = { preset, input, phase: 'saving', at: Date.now() }
      try {
        await saveSelectedCameraPreset(preset)
        state = { preset, input, phase: 'saved', at: Date.now() }
      } catch {
        state = { preset, input, phase: 'failed', at: Date.now() }
      }
      return
    default: throw new Error('Choose a valid preset action.')
  }
}
