import { create } from 'zustand'
import { IPC } from '../../shared/types'
import { isXboxMotionSpeeds } from '../../shared/xboxMotion'
import type { OverlayState, Trigger, AppSettings, Session, MappingPreset, DayChecklistKind } from '../../shared/types'

interface AppStore {
  // State
  overlayState: OverlayState | null
  triggers: Trigger[]
  selectedIndex: number
  playedIds: string[]
  loopMode: string
  settings: AppSettings | null
  currentSession: Session | null
  sessionList: Array<{ id: string; name: string; updatedAt: string }>
  showSettings: boolean
  showBrandKit: boolean
  showImport: boolean
  mappingPresets: MappingPreset[]
  compactMode: boolean
  leftPanelWidth: number
  showVisualEditor: boolean
  showStartingSoonEditor: boolean
  showDayChecklist: DayChecklistKind | null

  // Setters
  setOverlayState: (s: OverlayState) => void
  setTriggers: (t: Trigger[], selectedIndex: number, playedIds?: string[], loopMode?: string) => void
  setSettings: (s: AppSettings) => void
  setCurrentSession: (s: Session | null) => void
  setSessionList: (list: Array<{ id: string; name: string; updatedAt: string }>) => void
  setShowSettings: (show: boolean) => void
  setShowBrandKit: (show: boolean) => void
  setShowImport: (show: boolean) => void
  setMappingPresets: (presets: MappingPreset[]) => void
  addMappingPreset: (preset: MappingPreset) => void
  setCompactMode: (compact: boolean) => void
  setLeftPanelWidth: (width: number) => void
  setShowVisualEditor: (show: boolean) => void
  setShowStartingSoonEditor: (show: boolean) => void
  setShowDayChecklist: (kind: DayChecklistKind | null) => void
}

export const useStore = create<AppStore>((set) => ({
  overlayState: null,
  triggers: [],
  selectedIndex: -1,
  playedIds: [],
  loopMode: 'none',
  settings: null,
  currentSession: null,
  sessionList: [],
  showSettings: false,
  showBrandKit: false,
  showImport: false,
  mappingPresets: [],
  compactMode: false,
  leftPanelWidth: 300,
  showVisualEditor: false,
  showStartingSoonEditor: false,
  showDayChecklist: null,

  setOverlayState: (s) => set({ overlayState: s }),
  setTriggers: (t, selectedIndex, playedIds, loopMode) => set((state) => ({
    triggers: t,
    selectedIndex,
    playedIds: playedIds ?? state.playedIds,
    loopMode: loopMode ?? state.loopMode,
  })),
  setSettings: (s) => set({ settings: s, mappingPresets: s.mappingPresets ?? [] }),
  setCurrentSession: (s) => set({ currentSession: s }),
  setSessionList: (list) => set({ sessionList: list }),
  setShowSettings: (show) => set({ showSettings: show }),
  setShowBrandKit: (show) => set({ showBrandKit: show }),
  setShowImport: (show) => set({ showImport: show }),
  setMappingPresets: (presets) => set({ mappingPresets: presets }),
  addMappingPreset: (preset) => set((state) => ({
    mappingPresets: [...state.mappingPresets, preset],
  })),
  setCompactMode: (compact) => {
    set({ compactMode: compact })
    window.api.settingsSet('compactMode', compact)
    if (compact) {
      window.api.windowResize(600, 700)
    } else {
      window.api.windowResize(1100, 800)
    }
  },
  setLeftPanelWidth: (width) => {
    const clamped = Math.max(220, Math.min(600, Math.round(width)))
    set({ leftPanelWidth: clamped })
    window.api.settingsSet('leftPanelWidth', clamped)
  },
  setShowVisualEditor: (show) => set({ showVisualEditor: show }),
  setShowStartingSoonEditor: (show) => set({ showStartingSoonEditor: show }),
  setShowDayChecklist: (kind) => set({ showDayChecklist: kind }),
}))

// Initialize IPC listeners
export function initStoreListeners(): void {
  // Idempotent: clear any prior registration first. RecoveryBanner.restore()
  // re-calls this, and React StrictMode double-mounts App in dev — without this
  // the store listeners would stack and every state push would fire twice.
  window.api.removeAllListeners('overlay:state-update')
  window.api.removeAllListeners('triggers:updated')
  window.api.removeAllListeners('session:updated')
  window.api.removeAllListeners(IPC.SETTINGS_XBOX_INVERT_VERTICAL)
  window.api.removeAllListeners(IPC.SETTINGS_XBOX_MOTION_SPEEDS)

  window.api.on(IPC.SETTINGS_XBOX_MOTION_SPEEDS, (speeds) => {
    const store = useStore.getState()
    if (store.settings && (speeds === null || isXboxMotionSpeeds(speeds))) {
      store.setSettings({ ...store.settings, xboxMotionSpeeds: speeds })
    }
  })

  window.api.on('overlay:state-update', (state) => {
    useStore.getState().setOverlayState(state as OverlayState)
  })

  window.api.on('triggers:updated', (triggers, selectedIndex, playedIds, loopMode) => {
    useStore.getState().setTriggers(
      triggers as Trigger[],
      selectedIndex as number,
      playedIds as string[] | undefined,
      loopMode as string | undefined,
    )
  })

  window.api.on('session:updated', (session) => {
    useStore.getState().setCurrentSession(session as Session | null)
  })

  window.api.on(IPC.SETTINGS_XBOX_INVERT_VERTICAL, (inverted) => {
    const store = useStore.getState()
    if (store.settings && typeof inverted === 'boolean') {
      store.setSettings({ ...store.settings, xboxInvertVertical: inverted })
    }
  })
}

// Fetch initial state from main process
export async function loadInitialState(): Promise<void> {
  const [overlayState, triggerData, playlistStatus, settings, currentSession, sessionList] = await Promise.all([
    window.api.overlayGetState(),
    window.api.triggerList(),
    window.api.playlistGetStatus(),
    window.api.settingsGet(),
    window.api.sessionGetCurrent(),
    window.api.sessionList(),
  ])

  const store = useStore.getState()
  store.setOverlayState(overlayState)
  store.setTriggers(triggerData.triggers, triggerData.selectedIndex, playlistStatus.playedIds, playlistStatus.loopMode)
  store.setSettings(settings)
  if (settings.compactMode) {
    useStore.setState({ compactMode: true })
  }
  const savedWidth = (settings as { leftPanelWidth?: number }).leftPanelWidth
  if (typeof savedWidth === 'number' && savedWidth > 0) {
    useStore.setState({ leftPanelWidth: Math.max(220, Math.min(600, savedWidth)) })
  }
  store.setCurrentSession(currentSession)
  store.setSessionList(sessionList)
}
