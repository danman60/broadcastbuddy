import { app, BrowserWindow, shell, Menu } from 'electron'
import { join } from 'path'
import * as settings from './services/settings'
import * as overlay from './services/overlay'
import * as wsHub from './services/wsHub'
import * as wifiDisplay from './services/wifiDisplay'
import * as obsConnection from './services/obsConnection'
import * as slowZoom from './services/slowZoom'
import * as chatBridge from './services/chatBridge'
import * as ccRelay from './services/ccRelay'
import * as session from './services/session'
import * as events from './services/events'
import * as crashRecovery from './services/crashRecovery'
import * as backup from './services/backup'
import * as hotkeys from './services/hotkeys'
import * as systemMonitor from './services/systemMonitor'
import * as showMonitor from './services/showMonitor'
import * as voiceDirector from './services/voiceDirector'
import * as shotRecorder from './services/shotRecorder'
import * as padHelper from './services/padHelper'
import { runStartupChecks } from './services/startup'
import { startTabletLogServer, stopTabletLogServer } from './services/tabletLogServer'
import { registerIpcHandlers, pushState } from './ipc'
import { createLogger } from './logger'
import { IPC } from '../shared/types'
import * as autoDirector from './services/autoDirector'
import { initStationCapture, stopStationCapture, getStationCaptureStatus, onObsRecordState, reconcileObsRecording, markRecordingInterrupted, setOnPhotoCaptureChanged } from './services/stationCapture'
import { registerStationCaptureIpc, registerStationMediaScheme } from './stationCaptureIpc'

import { resolveObsCameraRoute, obsPluginSession, startObsPluginDock, stopObsPluginDock } from './obsPluginDock'

const logger = createLogger('main')
let pluginSession = obsPluginSession(process.argv)
const pluginOwnsLifecycle = Boolean(pluginSession)
let parentWatch: ReturnType<typeof setInterval> | null = null
registerStationMediaScheme()

// Xbox loop must keep running with OBS in front. backgroundThrottling:false alone didn't hold:
// the controller died after a few minutes behind OBS (DART 2026-10-30) — Chromium's occlusion
// tracking and intensive wake-up throttling still slow timers in covered windows.
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling')

let mainWindow: BrowserWindow | null = null
let quitting = false

/**
 * Broadcast a renderer-facing push to EVERY live BrowserWindow. Mirrors
 * ipc.ts sendToAllWindows — Overlay Mode floating panels share the same store
 * + IPC listeners, so shared state pushes must reach them too, not only the
 * main window (BrowserWindow.getAllWindows()[0]).
 */
function sendToAllWindows(channel: string, ...args: unknown[]): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, ...args)
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 900,
    minHeight: 600,
    title: 'BroadcastBuddy',
    show: !pluginSession,
    backgroundColor: '#1e1e2e',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // Keep timers at full rate while OBS is in front: the Xbox loop must not drop to 1 Hz.
      backgroundThrottling: false,
    },
  })

  mainWindow.on('close', (event) => {
    if (pluginSession && !quitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  // Gamepad loop stalls are logged by the renderer as "[pad] ..." — keep them in main.log.
  mainWindow.webContents.on('console-message', (_e, _level, message) => {
    if (message.startsWith('[pad]')) logger.warn(message)
  })

  // Remove the native File/Edit/View menu bar entirely.
  Menu.setApplicationMenu(null)
  mainWindow.setMenuBarVisibility(false)

  // Open external links in browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Load renderer
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// Single-instance lock (packaged builds only): a second launch would fail to
// bind the overlay HTTP (19080) + WS (19081) ports, leaving a broken window.
// Refuse the second instance and focus the existing one. Gated to packaged so
// the test harness (which launches many short-lived instances) is unaffected.
if (app.isPackaged && !app.requestSingleInstanceLock()) {
  logger.warn('Another BroadcastBuddy instance is already running — quitting this one')
  app.quit()
} else if (app.isPackaged) {
  app.on('second-instance', (_event, args) => {
    const next = obsPluginSession(args)
    if (next) {
      if (pluginSession && pluginSession.parent !== next.parent && pluginParentAlive(pluginSession.parent)) return
      pluginSession = next
      void app.whenReady().then(() => {
        if (pluginSession !== next) return
        startObsPluginDock(next, showMainWindow)
        if (!obsConnection.isConnectedTo('127.0.0.1', next.obsPort)) {
          markRecordingInterrupted()
          obsConnection.disconnect()
          connectConfiguredObs()
        }
      })
      return
    }
    showMainWindow()
  })
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow()
  const win = mainWindow!
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function pluginParentAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

function connectConfiguredObs(): void {
  const active = pluginSession
  const configured = settings.get('obsConnection')
  const target = active
    ? { host: '127.0.0.1', port: active.obsPort, password: active.password ?? (configured?.port === active.obsPort ? configured.password : '') }
    : configured
  if (!target?.host || !target.port) return
  obsConnection.connect(target.host, target.port, target.password)
    .then(() => logger.info(`OBS auto-connected: ${target.host}:${target.port}`))
    .catch((error) => {
      if (active !== pluginSession) return
      logger.warn(`OBS auto-connect failed (retrying every 3s): ${(error as Error).message}`)
      obsConnection.retryUntilConnected(target.host, target.port, target.password)
    })
}

app.whenReady().then(() => {
  // If we didn't get the single-instance lock, the app is quitting — don't
  // start servers that would collide with the primary instance.
  if (app.isPackaged && !app.hasSingleInstanceLock()) return
  logger.info('BroadcastBuddy starting...')

  // Reap orphaned wifi-display process from a previous crash before anything
  // else binds the discovery port.
  wifiDisplay.killOrphanedProcess()

  // 1. Load settings
  const serverConfig = settings.get('server')
  const overlayStyling = settings.get('overlay')

  // 2. Initialize overlay with saved styling
  overlay.updateStyling(overlayStyling)

  // 2b. Restore persistent graphics/feature-card logo (data URL or '').
  const savedFcLogo = settings.get('featureCardLogoPath')
  if (savedFcLogo) overlay.setFeatureCardLogo(savedFcLogo)

  // 3. Register IPC handlers
  registerIpcHandlers(() => Boolean(pluginSession))
  registerStationCaptureIpc()
  const validCaptureOwner = (): boolean =>
    !pluginSession || obsConnection.isConnectedTo('127.0.0.1', pluginSession.obsPort)
  obsConnection.setOnRecordStateChanged((state) => { if (validCaptureOwner()) onObsRecordState(state) })
  obsConnection.onConnected(() => { if (validCaptureOwner()) void reconcileObsRecording() })
  obsConnection.onDisconnected(markRecordingInterrupted)
  setOnPhotoCaptureChanged(wsHub.broadcastState)
  initStationCapture(pluginOwnsLifecycle
    ? (config) => resolveObsCameraRoute(config, pluginSession?.obsPort ?? 0)
    : undefined)

  // 4. Create window
  createWindow()
  if (pluginSession) startObsPluginDock(pluginSession, showMainWindow)
  if (pluginOwnsLifecycle) {
    parentWatch = setInterval(() => {
      if (pluginSession && pluginParentAlive(pluginSession.parent)) return
      const capture = getStationCaptureStatus()
      if (!capture.recording && !capture.books.some((book) => book.state === 'processing')) app.quit()
    }, 2_000)
    parentWatch.unref()
  }

  // 5. Start HTTP server (overlay page)
  overlay.startServer(serverConfig.httpPort, serverConfig.wsPort)

  // 6. Start WebSocket hub
  wsHub.start(serverConfig.wsPort)

  // 7. Wire state change → broadcast to WS clients AND refresh the BB window.
  // pushState() is what updates the renderer (playlist highlight + overlay state);
  // without it, advances arriving via WS (Stream Deck) or hotkeys (F6) updated the
  // deck/tablet + wire but left the app UI frozen. Every mutation now refreshes both.
  overlay.setOnStateChange(() => {
    wsHub.broadcastState()
    pushState()
  })

  // 8. Tablet log sink (POST endpoint for CSController logs)
  try {
    startTabletLogServer()
  } catch (err) {
    logger.warn(`tabletLogServer start failed: ${err instanceof Error ? err.message : err}`)
  }

  // 9. Auto-start wifi display if configured
  const wdSettings = settings.get('wifiDisplay')
  if (wdSettings?.autoStart && wdSettings.monitorIndex !== null) {
    wifiDisplay.start().then(() => {
      logger.info('Auto-started wifi display streaming')
    }).catch((err: Error) => {
      logger.warn(`Auto-start wifi display failed: ${err.message}`)
    })
  }

  // 10. Wire slow-zoom scene-change watcher + push status updates to renderer.
  //     Safe to register even with OBS disconnected — the scene-change hook
  //     only fires while a live OBS connection exists.
  slowZoom.register()
  autoDirector.init()
  slowZoom.setOnStatusChanged((status) => {
    sendToAllWindows(IPC.OBS_SLOW_ZOOM_STATUS_UPDATE, status)
  })

  // 11. Restore transition auto-revert preference. The flag is read by the
  //     OBS event handler each time a transition ends — flipping it here is
  //     idempotent and survives OBS reconnects without re-init.
  const revertPref = settings.get('obsTransitionRevert')
  if (revertPref) obsConnection.setTransitionRevertEnabled(true)

  // 11b. Auto-connect to OBS from saved settings (fire-and-forget, fail-soft).
  //      Removes the manual Connect click every show; a failure (OBS not running)
  //      is logged and ignored, exactly like the existing OBS-down fail-soft path.
  connectConfiguredObs()

  // 12. Operator event log → renderer live fanout.
  events.setOnEvent((record) => {
    sendToAllWindows(IPC.EVENTS_NEW, record)
  })
  events.recordEvent('system', 'BroadcastBuddy started')

  // 12b. Auto-load the most-recent saved session so operator edits persist across
  //      restarts. The debounced auto-save in overlay.notifyChange() only engages
  //      when a session is loaded; without this, a normal boot leaves
  //      currentSession=null and every styling/playlist edit is lost on restart.
  //      getMostRecentSession() also sets the module currentSession. Skipped if a
  //      session is somehow already set; no-op on a fresh profile (no sessions).
  if (!session.getCurrentSession()) {
    try {
      const recent = session.getMostRecentSession()
      if (recent) {
        overlay.loadSessionState(
          recent.triggers,
          recent.styling,
          recent.companyLogoDataUrl,
          recent.clientLogoDataUrl,
          recent.selectedIndex,
          recent.playedIds,
          recent.loopMode,
          recent.notes,
          recent.streamConfig,
        )
        logger.info(`Auto-loaded most-recent session: ${recent.name}`)
      }
    } catch (err) {
      logger.warn(`Auto-load session failed: ${err instanceof Error ? err.message : err}`)
    }
  }

  // 13. Crash recovery — snapshot provider + dirty-marker check + periodic snapshots.
  crashRecovery.setSnapshotProvider(() => {
    const cur = session.getCurrentSession()
    return {
      savedAt: new Date().toISOString(),
      currentSessionId: cur?.id ?? null,
      currentSessionName: cur?.name ?? null,
      triggers: overlay.getTriggers(),
      overlayState: overlay.getOverlayState(),
    }
  })
  const recovery = crashRecovery.checkAndRecover() // (re)arms the dirty marker for this run
  crashRecovery.startSnapshots()
  if (recovery.available) {
    sendToAllWindows(IPC.RECOVERY_CHECK, recovery)
  }
  if (crashRecovery.wasUnclean()) showMonitor.noteUncleanRestart(recovery.lastActive)

  // 14. Settings backup — once now + hourly.
  backup.startBackupSchedule()

  // 15. Startup sanity checks (non-blocking) → renderer.
  runStartupChecks().then((report) => {
    sendToAllWindows(IPC.STARTUP_REPORT, report)
  }).catch((err) => logger.warn(`Startup checks failed: ${err instanceof Error ? err.message : err}`))

  // 16. Global hotkeys (fire/hide/next/prev/record/replay — work unfocused).
  hotkeys.register()

  // 17. System monitor — CPU/RAM/disk stats + low-disk alerts to the renderer.
  systemMonitor.startMonitoring()

  // 17b. Show monitor — OBS/recording/stream/camera alerts → WS state (OBS dock) + OS notification.
  showMonitor.setOnHealthChanged(() => wsHub.broadcastState())
  showMonitor.startShowMonitor()

  // 18. Voice-driven PTZ director — spawns the bundled voice-helper.exe only when
  //     voiceEnabled + a camera host is set; otherwise a complete no-op.
  voiceDirector.startVoiceDirector()

  // 18b. Shot recorder: rebuild the voice grammar whenever the saved-move list
  //      changes, so recorded moves become spoken-recallable (decoupled callback
  //      avoids a shotRecorder↔voiceDirector import cycle).
  shotRecorder.setOnMovesChanged(() => voiceDirector.refreshGrammar())

  // 18c. Xbox controller via XInput — works while OBS (not BB) has focus.
  padHelper.startPadHelper(() => {
    // Minimized counts as present: isVisible() is false when minimized, which sent the pad to another
    // window and left the camera dead until BB was restored (DART 2026-10-31 14:55).
    if (mainWindow && !mainWindow.isDestroyed() && (pluginSession || mainWindow.isVisible() || mainWindow.isMinimized())) return [mainWindow]
    return BrowserWindow.getAllWindows().filter((w) => w !== mainWindow).slice(0, 1)
  })

  logger.info('All services started')
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  quitting = true
  logger.info('Shutting down...')
  events.recordEvent('system', 'BroadcastBuddy shutting down')
  crashRecovery.stopSnapshots()
  backup.stopBackupSchedule()
  hotkeys.unregister()
  systemMonitor.stopMonitoring()
  showMonitor.stopShowMonitor()
  voiceDirector.stopVoiceDirector()
  padHelper.stopPadHelper()
  // Final settings backup, then mark a clean shutdown so next launch doesn't
  // offer recovery.
  backup.backupSettings()
  crashRecovery.clearDirty()
  crashRecovery.discardSnapshot()
  wifiDisplay.cleanup()
  stopTabletLogServer()
  stopStationCapture()
  stopObsPluginDock()
  if (parentWatch) clearInterval(parentWatch)
  chatBridge.disconnect()
  ccRelay.disconnect()
  wsHub.stop()
  overlay.stopServer()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})
