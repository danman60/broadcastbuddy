/**
 * gamepad — raw Web Gamepad API driver for the PTZ control panel (zero deps).
 *
 * A requestAnimationFrame poll re-reads navigator.getGamepads() EVERY frame
 * (never cached — Chrome returns a fresh snapshot each call). This driver runs
 * BOTH PTZ cameras at once off one controller: the LEFT stick flies camera 1
 * and the RIGHT stick flies camera 2 (both written EVERY frame to the per-camera
 * desiredState in cameraControl.ts via setGimbalFor). Continuous motion goes
 * through cameraControl; discrete actions (slow-zoom glides, record toggle,
 * presets, home, AI) fire through GamepadCallbacks.
 *
 * W3C "standard" mapping (https://w3c.github.io/gamepad/#remapping):
 *   axes:    0 LX · 1 LY · 2 RX · 3 RY
 *   buttons: 0 A · 1 B · 2 X · 3 Y · 4 LB · 5 RB · 6 LT · 7 RT · 8 Back · 9 Start
 *            10 LS · 11 RS · 12 Up · 13 Down · 14 Left · 15 Right · 16 Guide
 *
 * Two cameras under the OBS dock (cameras 1 and 2 set, "1 + 2" chosen): the left side is camera 1, the
 * right side is camera 2. Each stick pans and tilts, LT/RT zoom in, LB/RB zoom out, D-pad and A/B/X/Y
 * are presets 1–4 in matching positions (Down/A, Right/B, Left/X, Up/Y). View and Start as below.
 *
 * One camera in hand (single camera, or "One" chosen under the OBS dock): both sticks pan, left stick Y
 * tilts, right stick Y zooms. Start toggles Auto, LB/RB step Auto Zoom, A/B/X/Y control presets 1–4.
 * D-pad Left/Up/Right picks camera 1/2/3, D-pad Down sends it to the stage screen, View flips the screen.
 * The OBS dock supports press-and-hold saves, and vertical tilt can be inverted.
 *
 * Standalone dual camera mapping (both active, no OBS dock):
 *   - LEFT stick  → camera 1 pan/tilt (tilt inverted: stick-up = tilt-up).
 *   - RIGHT stick → camera 2 pan/tilt (tilt inverted: stick-up = tilt-up).
 *   - LT(6) HOLD → camera 1 zoom IN, velocity-dependent (light pull = crawl,
 *     full pull = still-slow max). Release = crisp zoom stop.
 *   - RT(7) HOLD → camera 2 zoom IN (same velocity mapping).
 *   - LB(4) HOLD → camera 1 slow zoom OUT (constant slow speed). Release stops.
 *   - RB(5) HOLD → camera 2 slow zoom OUT. Trigger wins if both held.
 *   - Back(8) edge → onRecordToggle() (start/stop recording a manual move).
 *   - A/B/X/Y (0–3) → recall preset 1–4 (edge-triggered).
 *   - D-pad (12–15) → recall preset 5–8 (edge-triggered).
 *   - Guide(16) → goHome. Start/Menu(9) → toggle AI. LS(10) → cycle tracking speed.
 *   - RS(11) → cycle stick AXIS LOCK free → pan-only → tilt-only (both sticks).
 *
 * REMOVED vs. the single-active-camera driver:
 *   - LB-as-SAVE-preset modifier (LB is now cam-1 slow pull-out; presets recall only).
 *   - RB-as-fine-mode ×0.3 (RB is now cam-2 slow pull-out). No fine mode.
 *   - Back-as-toggle-active-camera (Back now records). Both sticks are always live,
 *     so there's no "active camera" to toggle for the gamepad path.
 *   - Trigger/right-stick-Y proportional zoom (triggers are now discrete slow-zoom
 *     glides; the right stick is camera 2's pan/tilt).
 *
 * Interlock (per-stick, v2): each stick disables ITS OWN camera's AI on the first
 * deflection past the deadzone (edge-triggered — not every frame):
 *   - LEFT stick deflects  → cameraSetAiEnableFor({camera:1, on:false})  (Cam 1 AI off)
 *   - RIGHT stick deflects → cameraSetAiEnableFor({camera:2, on:false})  (Cam 2 AI off)
 * The latch resets when that stick returns to center, so re-deflecting after a
 * manual AUTO re-enable disables that camera's AI again. The single global
 * onManualLatched still fires (on either stick) to drive the panel's manual-latch
 * UI; onManualLatchedFor(cam) additionally notifies the renderer per camera.
 * This closes the v1 gap where driving the non-active camera didn't stop its AI.
 *
 * Disconnect: gamepaddisconnected → immediately stopAllNow() + clear state.
 */

import * as control from './cameraControl'
import { DEFAULT_XBOX_GIMBAL_SPEED, DEFAULT_XBOX_ZOOM_SPEED, type XboxMotionSpeeds } from '../../shared/xboxMotion'
import { PRESET_HOLD_MS, type PresetGesture } from '../../shared/obsPlugin'

// Default max gimbal velocity at full stick deflection (operator-tunable via
// Settings → cameraStickMaxSpeed). Gimbal accepts ±180; 178 was near-max and made
// on-air moves jerky. 30 ≈ 23°/s max pan (0.78°/s per unit), so a half-deflection
// with default expo crawls at ~6°/s — deliberate, cinematic.
export const DEFAULT_STICK_MAX_SPEED = DEFAULT_XBOX_GIMBAL_SPEED
// Hold-to-zoom: trigger analog value → zoom-in velocity (camera-native 0–10
// scale, capped LOW so even a full pull reads as a slow cinematic push).
const ZOOM_TRIGGER_DEADZONE = 0.08
const ZOOM_IN_MAX_SPEED = DEFAULT_XBOX_ZOOM_SPEED // full trigger pull
const ZOOM_OUT_SPEED = 2 // bumper hold — constant slow pull-out
const TRACKING_SPEED_MODES = 6 // 0–5

export interface GamepadCallbacks {
  /** One-camera mode: D-pad Left/Up/Right picks which camera the pad drives. */
  onSelectCamera: (camera: 1 | 2 | 3) => void
  /** One-camera mode: D-pad Down puts the camera in hand on the stage screen. */
  onScreenCamera: (camera: 1 | 2 | 3) => void
  /** One-camera mode: View flips the stage screen between animation and live camera. */
  onScreenFlip: () => void
  /** Recall stored preset n (1-based). */
  onRecallPreset: (n: number) => void
  /** Go to Home (safe wide). */
  onGoHome: () => void
  /** Toggle AUTO/MANUAL (AI tracking). */
  onToggleAi: () => void
  /** Cycle tracking-speed mode (0–5). */
  onCycleTrackingSpeed: (mode: number) => void
  /** Start/stop recording a manual move (Back button edge). */
  onRecordToggle: () => void
  /** Cycle stick axis lock free → pan-only → tilt-only (RS click). */
  onCycleAxisLock: () => void
  /** Interlock latched manual (a stick deflection forced AI off) — global UI latch. */
  onManualLatched: () => void
  /** Per-camera interlock latch: that stick's first deflection forced that camera's AI off. */
  onManualLatchedFor: (cam: 1 | 2 | 3) => void
  /** Replay a recorded shot (assignable buttons). */
  onReplayMove: (id: number) => void
  /** Start/stop cycling through every recorded shot. */
  onCycleMoves: () => void
  /** Auto Director on/off. */
  onAutoDirector: () => void
  /** Connection state changed — pass the pad label or null. */
  onConnection: (label: string | null) => void
}

/** Assignable buttons (W3C standard index → name) and their factory actions. Sticks' zoom
 *  buttons (LB/RB/LT/RT) stay fixed. Actions: preset:N, home, ai, trackSpeed, record,
 *  axisLock, move:ID, cycleMoves, autoDirector, none. */
export const XBOX_BUTTONS: { index: number; name: string; def: string }[] = [
  { index: 0, name: 'A', def: 'preset:1' },
  { index: 1, name: 'B', def: 'preset:2' },
  { index: 2, name: 'X', def: 'preset:3' },
  { index: 3, name: 'Y', def: 'preset:4' },
  { index: 12, name: 'D-pad Up', def: 'preset:5' },
  { index: 13, name: 'D-pad Down', def: 'preset:6' },
  { index: 14, name: 'D-pad Left', def: 'preset:7' },
  { index: 15, name: 'D-pad Right', def: 'preset:8' },
  { index: 16, name: 'Xbox (Guide)', def: 'home' },
  { index: 8, name: 'View (Back)', def: 'record' },
  { index: 9, name: 'Menu (Start)', def: 'ai' },
  { index: 10, name: 'Left stick click', def: 'trackSpeed' },
  { index: 11, name: 'Right stick click', def: 'axisLock' },
]

// Dock two-camera mode: button index → [camera, preset]. Same position on each side = same preset.
const PAIR_PRESETS: Record<number, [1 | 2, number]> = {
  13: [1, 1], 15: [1, 2], 14: [1, 3], 12: [1, 4],
  0: [2, 1], 1: [2, 2], 2: [2, 3], 3: [2, 4],
}

interface PresetPress {
  camera?: 1 | 2
  preset: number
  ready: Promise<boolean>
  startedAt: number | null
  submitted: boolean
  cancelled: boolean
}

export type AxisLock = 'free' | 'pan' | 'tilt'

export interface GamepadConfig {
  deadzone: number // 0–1 (default 0.12)
  expo: number // 0–1 (default 0.6)
  maxSpeed?: number // max gimbal velocity at full deflection, 1–178 (default 30)
  // Axis lock: 'pan' = pan only (tilt zeroed — no more up/down drift during a
  // simple pan), 'tilt' = tilt only, 'free' = both. Applies to BOTH sticks.
  axisLock?: AxisLock
  invertVertical?: boolean
  singlePtzSpeeds?: XboxMotionSpeeds
}

interface ButtonEdges {
  // last-frame pressed snapshot for edge detection
  pressed: boolean[]
}

// ── Haptic confirms ──────────────────────────────────────────────────────────
// The operator's eyes are on the stage/program monitor, not the panel — mode
// changes must be FELT. Chromium exposes dual-rumble via vibrationActuator.
// All calls are fire-and-forget + guarded: a pad with no actuator no-ops.
interface HapticActuator {
  playEffect?: (type: string, params: Record<string, number>) => Promise<unknown>
}
function rumble(pad: Gamepad, durationMs: number, strong: number, weak: number): void {
  const act = (pad as Gamepad & { vibrationActuator?: HapticActuator }).vibrationActuator
  if (!act?.playEffect) return
  void act.playEffect('dual-rumble', {
    duration: durationMs,
    strongMagnitude: strong,
    weakMagnitude: weak,
  }).catch(() => { /* actuator busy/unsupported — ignore */ })
}
/** Two short pulses — used for record toggle so it's distinct from a preset tap. */
function rumbleDouble(pad: Gamepad): void {
  rumble(pad, 120, 0.9, 0.6)
  setTimeout(() => rumble(pad, 120, 0.9, 0.6), 200)
}

// Clamp each configured axis even when a controller reports a square diagonal.
function scaleAxis(value: number, limit: number): number {
  return Math.max(-1, Math.min(1, value)) * limit
}

/** Scaled radial deadzone + expo on a 2D stick vector. */
function applyDeadzoneExpo(
  x: number,
  y: number,
  deadzone: number,
  expo: number,
): { x: number; y: number } {
  const m = Math.hypot(x, y)
  if (m <= deadzone) return { x: 0, y: 0 }
  // Rescale magnitude so it ramps 0→1 across [deadzone, 1].
  const scaled = (m - deadzone) / (1 - deadzone)
  const ux = x / m
  const uy = y / m
  // Expo curve on the (already rescaled) magnitude.
  const e = expo
  const curved = (1 - e) * scaled + e * scaled * scaled * scaled
  return { x: ux * curved, y: uy * curved }
}

// XInput state relayed from main (pad-helper.exe). Unlike navigator.getGamepads() it keeps
// flowing while OBS has focus, so it wins whenever it is fresh.
interface XinputState { c: boolean; b?: number[]; a?: number[] }
const XINPUT_FRESH_MS = 2500

export class GamepadController {
  private raf: ReturnType<typeof setTimeout> | undefined
  private xinput: XinputState | null = null
  private xinputAt = 0
  private offXinput: (() => void) | null = null
  private running = false
  private edges: ButtonEdges = { pressed: [] }
  private connectedLabel: string | null = null
  private trackingMode = 2 // default 'slow'
  private aiEnabled = true
  private buttonMap: Record<string, string> = {}
  private presetPress: PresetPress | null = null
  // Per-stick AI interlock latches (edge-triggered; reset when the stick centers).
  private latched1 = false // Camera 1 manual input has disabled its AI since last centered
  private latched2 = false // RIGHT stick has disabled Cam 2 AI since last centered

  constructor(
    private cb: GamepadCallbacks,
    private cfg: GamepadConfig,
  ) {}

  /** Begin polling. Wires connect/disconnect listeners. Idempotent. */
  start(): void {
    if (this.running) return
    this.running = true
    window.addEventListener('gamepadconnected', this.onConnected)
    window.addEventListener('gamepaddisconnected', this.onDisconnected)
    // Pick up an already-connected pad (after the activation gesture).
    this.detectExisting()
    this.offXinput = window.api?.onGamepadXinput?.((st) => {
      if (this.xinput?.c && !st.c) this.finishPresetPress('cancel')
      this.xinput = st
      this.xinputAt = Date.now()
    }) ?? null
    this.loop()
  }

  /** Stop polling + flush a stop so the camera doesn't drift. */
  stop(): void {
    this.lastTick = 0
    if (!this.running) return
    this.running = false
    clearTimeout(this.raf)
    this.offXinput?.()
    this.offXinput = null
    this.finishPresetPress('cancel')
    window.removeEventListener('gamepadconnected', this.onConnected)
    window.removeEventListener('gamepaddisconnected', this.onDisconnected)
    control.stopAllNow()
  }

  private target: 1 | 2 | 3 = 1
  /** Which camera the one-camera mapping drives. Stops the camera being let go of. */
  setTarget(camera: 1 | 2 | 3): void {
    if (camera === this.target) return
    this.finishPresetPress('cancel')
    control.setGimbalFor(this.target, 0, 0)
    control.setZoomFor(this.target, null)
    this.target = camera
    this.latched1 = false
  }

  private singlePtz = false
  setSinglePtz(on: boolean): void {
    if (!on) this.finishPresetPress('cancel')
    this.singlePtz = on
  }

  private pair = false
  /** Dock two-camera mapping: left side drives camera 1, right side camera 2. */
  setPair(on: boolean): void {
    if (on === this.pair) return
    this.finishPresetPress('cancel')
    this.pair = on
    this.latched1 = false
    this.latched2 = false
    control.stopAllNow() // a held stick must not leave the camera it was driving moving
  }

  private startPresetPress(preset: number, pad: Gamepad, camera?: 1 | 2): void {
    const ready = window.api.cameraDockPresetGesture(preset, 'hold', camera)
    const press: PresetPress = { camera, preset, ready, startedAt: null, submitted: false, cancelled: false }
    this.presetPress = press
    void ready.then((handled) => {
      if (press.cancelled) return
      if (handled) press.startedAt = Date.now()
      else this.runAction(`preset:${preset}`, pad)
    }).catch(() => undefined)
  }

  private finishPresetPress(gesture: Extract<PresetGesture, 'cancel' | 'recall'>): void {
    const press = this.presetPress
    if (!press) return
    this.presetPress = null
    press.cancelled = gesture === 'cancel'
    if (press.submitted) return
    void press.ready.then((handled) => handled && window.api.cameraDockPresetGesture(press.preset, gesture, press.camera)).catch(() => undefined)
  }

  /** Operator's dual-camera button assignments. Missing entries use the default. */
  setButtonMap(map: Record<string, string> | undefined): void {
    this.buttonMap = map ?? {}
  }

  private runAction(action: string, pad: Gamepad): void {
    const [kind, arg] = action.split(':')
    switch (kind) {
      case 'preset':
        rumble(pad, 60, 0.3, 0.5) // felt confirm: preset recall accepted
        this.cb.onRecallPreset(Number(arg))
        break
      case 'move':
        rumble(pad, 60, 0.3, 0.5)
        this.cb.onReplayMove(Number(arg))
        break
      case 'autoDirector':
        rumbleDouble(pad)
        this.cb.onAutoDirector()
        break
      case 'cycleMoves':
        rumbleDouble(pad)
        this.cb.onCycleMoves()
        break
      case 'home':
        this.cb.onGoHome()
        break
      case 'record':
        rumbleDouble(pad) // double pulse: unmistakable
        this.cb.onRecordToggle()
        break
      case 'ai':
        this.aiEnabled = !this.aiEnabled
        this.cb.onToggleAi()
        break
      case 'trackSpeed':
        this.trackingMode = (this.trackingMode + 1) % TRACKING_SPEED_MODES
        this.cb.onCycleTrackingSpeed(this.trackingMode)
        break
      case 'axisLock':
        rumble(pad, 100, 0.6, 0.6)
        this.cb.onCycleAxisLock()
        break
    }
  }

  /** Sync external AI state (so the interlock doesn't re-latch needlessly). */
  setAiEnabled(on: boolean): void {
    this.aiEnabled = on
  }

  updateConfig(cfg: GamepadConfig): void {
    this.cfg = cfg
  }

  private onConnected = (e: GamepadEvent): void => {
    this.connectedLabel = e.gamepad.id
    this.cb.onConnection(e.gamepad.id)
  }

  private onDisconnected = (): void => {
    this.finishPresetPress('cancel')
    this.connectedLabel = null
    this.edges.pressed = []
    this.latched1 = false
    this.latched2 = false
    control.stopAllNow()
    this.cb.onConnection(null)
  }

  private detectExisting(): void {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []
    for (const p of pads) {
      if (p) {
        this.connectedLabel = p.id
        this.cb.onConnection(p.id)
        return
      }
    }
  }

  /** Find the first live pad. Re-read every frame (Chrome snapshots are stale). */
  private firstPad(): Gamepad | null {
    const x = this.xinput
    if (x?.c && x.b && x.a && Date.now() - this.xinputAt < XINPUT_FRESH_MS) {
      return {
        id: 'Xbox controller (XInput)',
        axes: x.a,
        buttons: x.b.map((v) => ({ pressed: v > 0.5, touched: v > 0, value: v })),
      } as unknown as Gamepad
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : []
    for (const p of pads) if (p) return p
    return null
  }

  private edgePress(index: number, pressed: boolean): boolean {
    const prev = this.edges.pressed[index] ?? false
    this.edges.pressed[index] = pressed
    return pressed && !prev
  }

  private lastTick = 0
  private lastAlive = 0
  private loop = (): void => {
    if (!this.running) return
    const t = Date.now()
    if (this.lastTick && t - this.lastTick > 500) {
      this.finishPresetPress('cancel')
      console.warn(`[pad] controller loop stalled ${t - this.lastTick} ms (window hidden=${document.hidden})`)
    }
    this.lastTick = t
    // Diagnostic: controller stops working with OBS in front after a while (DART 2026-10-30) — no cause in the log yet.
    if (t - this.lastAlive > 10000 && !document.hasFocus()) {
      this.lastAlive = t
      console.warn(`[pad] alive (unfocused) hidden=${document.hidden} xinput=${this.xinput ? (this.xinput.c ? 'connected' : 'none') : 'never'} age=${this.xinputAt ? t - this.xinputAt : -1}ms`)
    }
    const pad = this.firstPad()
    if (pad) {
      if (this.connectedLabel !== pad.id) {
        this.finishPresetPress('cancel')
        this.connectedLabel = pad.id
        this.cb.onConnection(pad.id)
      }
      this.processPad(pad)
    } else this.finishPresetPress('cancel')
    // setTimeout, not requestAnimationFrame: rAF stops when the BB window is hidden behind OBS.
    this.raf = setTimeout(this.loop, 16)
  }

  private processPad(pad: Gamepad): void {
    const btn = (i: number): GamepadButton | undefined => pad.buttons[i]
    const pressed = (i: number): boolean => !!btn(i)?.pressed
    const analog = (i: number): number => btn(i)?.value ?? 0

    const pair = this.pair
    const one = this.singlePtz && !pair
    const scale = this.cfg.maxSpeed ?? DEFAULT_STICK_MAX_SPEED
    const lock = this.cfg.axisLock ?? 'free'
    const custom = this.singlePtz ? this.cfg.singlePtzSpeeds : undefined

    // Camera 1 pan/tilt from the left stick. The browser's Y axis is down-positive.
    const lx = pad.axes[0] ?? 0
    const ly = pad.axes[1] ?? 0
    const lStick = applyDeadzoneExpo(lx, ly, this.cfg.deadzone, this.cfg.expo)
    // The Tail 2 moved downward with positive pitch on the one-camera station.
    const tiltDirection = this.singlePtz && !this.cfg.invertVertical ? 1 : -1
    const tilt = custom ? scaleAxis(lStick.y, custom.tilt) : lStick.y * scale
    const pitch1 = lock === 'pan' ? 0 : tiltDirection * tilt

    const rx = pad.axes[2] ?? 0
    const ry = pad.axes[3] ?? 0
    // In single-camera mode apply the right-stick deadzone separately to pan and zoom.
    const rStick = applyDeadzoneExpo(rx, one ? 0 : ry, this.cfg.deadzone, this.cfg.expo)
    const pan1 = one && Math.abs(rStick.x) > Math.abs(lStick.x) ? rStick.x : lStick.x
    const pan = custom ? scaleAxis(pan1, custom.pan) : pan1 * scale
    const yaw1 = lock === 'tilt' ? 0 : pan
    const yaw2 = one || lock === 'tilt' ? 0 : custom ? scaleAxis(rStick.x, custom.pan) : rStick.x * scale
    const pitch2 = one || lock === 'pan' ? 0 : tiltDirection * (custom ? scaleAxis(rStick.y, custom.tilt) : rStick.y * scale)

    // Disable tracking on the camera receiving its first manual move.
    const moving1 = yaw1 !== 0 || pitch1 !== 0
    const moving2 = yaw2 !== 0 || pitch2 !== 0

    const first = one ? this.target : 1
    if (moving1 && !this.latched1) {
      this.latched1 = true
      rumble(pad, 80, 0.4, 0.7) // felt confirm: tracking is now OFF (manual)
      void window.api.cameraSetAiEnableFor({ camera: first, on: false })
      this.cb.onManualLatchedFor(first)
    } else if (!moving1) {
      this.latched1 = false
    }
    if (moving2 && !this.latched2) {
      this.latched2 = true
      rumble(pad, 80, 0.4, 0.7) // felt confirm: Cam 2 AI is now OFF (manual)
      void window.api.cameraSetAiEnableFor({ camera: 2, on: false })
      this.cb.onManualLatchedFor(2)
    } else if (!moving2) {
      this.latched2 = false
    }

    // ── Global UI latch: any deflection drives the panel's manual-latch indicator. ──
    // It switches Auto off on the panel's camera, so with two in hand only that camera's stick may do it.
    const latches = pair ? (this.target === 1 && moving1) || (this.target === 2 && moving2) : moving1 || moving2
    if (latches && this.aiEnabled) {
      this.aiEnabled = false
      void window.api.cameraSetAiEnable({ on: false })
      this.cb.onManualLatched()
    }

    // ── Write per-camera desiredState every frame (cameraControl flushes both) ──
    control.setGimbalFor(first, yaw1, pitch1)
    if (!one) control.setGimbalFor(2, yaw2, pitch2)

    // ── HOLD-to-zoom: trigger = velocity-dependent zoom IN, bumper = slow zoom
    // OUT. Written to the per-camera desiredState every frame — cameraControl's
    // 10Hz flush dedupes and sends ONE crisp stop on release. Trigger wins if
    // both are held on the same side.
    const zoomFor = (cam: 1 | 2, trigger: number, bumperHeld: boolean): void => {
      const limit = custom?.zoom ?? ZOOM_IN_MAX_SPEED
      if (trigger > ZOOM_TRIGGER_DEADZONE) {
        const speed = Math.max(1, Math.min(limit, Math.ceil(trigger * limit)))
        control.setZoomFor(cam, { dir: 'in', speed })
      } else if (bumperHeld) {
        control.setZoomFor(cam, { dir: 'out', speed: Math.min(ZOOM_OUT_SPEED, limit) })
      } else {
        control.setZoomFor(cam, null)
      }
    }
    if (one) {
      const zoom = applyDeadzoneExpo(0, ry, this.cfg.deadzone, this.cfg.expo).y
      const limit = custom?.zoom ?? ZOOM_IN_MAX_SPEED
      const speed = Math.min(limit, Math.ceil(Math.abs(zoom) * limit))
      control.setZoomFor(first, speed ? { dir: zoom < 0 ? 'in' : 'out', speed } : null)
    } else {
      zoomFor(1, analog(6), pressed(4)) // LT / LB → camera 1
      zoomFor(2, analog(7), pressed(5)) // RT / RB → camera 2
    }

    for (const b of XBOX_BUTTONS) {
      const down = pressed(b.index)
      const edge = this.edgePress(b.index, down)
      const [camera, preset] = pair ? PAIR_PRESETS[b.index] ?? [] : [undefined, b.index < 4 ? b.index + 1 : undefined]
      if (this.singlePtz && preset) {
        if (edge && !this.presetPress) this.startPresetPress(preset, pad, camera)
        // Both thumbs at once: only one hold is tracked, so the second press recalls straight away.
        else if (edge && camera) void window.api.cameraRecallPresetFor({ camera, n: preset })
        const press = this.presetPress
        if (press?.preset === preset && press.camera === camera) {
          if (!down) this.finishPresetPress('recall')
          else if (!press.submitted && press.startedAt !== null && Date.now() - press.startedAt >= PRESET_HOLD_MS) {
            press.submitted = true
            void window.api.cameraDockPresetGesture(preset, 'save', camera).catch(() => undefined)
          }
        }
        continue
      }
      if (!edge) continue
      if (this.singlePtz) {
        if (b.index === 9) this.runAction(b.def, pad)
        // The D-pad never reaches here with two cameras in hand: it is camera 1's presets.
        const picked = ({ 14: 1, 12: 2, 15: 3 } as const)[b.index as 12 | 14 | 15]
        if (picked) { rumble(pad, 60, 0.3, 0.5); this.cb.onSelectCamera(picked) }
        if (b.index === 13) { rumble(pad, 100, 0.6, 0.6); this.cb.onScreenCamera(this.target) }
        if (b.index === 8) { rumbleDouble(pad); this.cb.onScreenFlip() }
      } else {
        this.runAction(this.buttonMap[b.index] ?? b.def, pad)
      }
    }
    const tighter = this.edgePress(4, pressed(4))
    const wider = this.edgePress(5, pressed(5))
    if (one && tighter !== wider) {
      void window.api.cameraStepTrackingZoom(tighter ? -1 : 1).catch((error) => console.warn('[pad] Auto Zoom:', error.message))
    }
  }
}
