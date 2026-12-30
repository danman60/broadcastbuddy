import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useStore } from '../store/useStore'
import type { AppSettings, MonitorInfo, WifiDisplaySettings, BackupInfo, HotkeyConfig, AutoDirectorConfig } from '../../shared/types'
import { DEFAULT_WIFI_DISPLAY, DEFAULT_HOTKEYS } from '../../shared/types'
import { StreamDeckPluginSection } from './StreamDeckPluginSection'
import { VoicePanel } from './VoicePanel'
import { ShotRecorderPanel } from './ShotRecorderPanel'
import { StationCapturePanel } from './StationCapturePanel'
import '../styles/settings.css'
import { XBOX_BUTTONS } from '../lib/gamepad'

// Tabbed Settings (pattern from CompSyncElectronApp): each existing .settings-group
// is mapped to a tab by its title; an effect show/hides groups by the active tab, so
// the section JSX below needs no changes. Add a new group's title prefix here to slot
// it under a tab (falls back to General if unmatched).
const SETTINGS_TABS: { id: string; label: string; sections: string[] }[] = [
  { id: 'general', label: 'General', sections: ['App Updates', 'Server', 'Global Hotkeys', 'Settings Backups'] },
  { id: 'obs', label: 'OBS', sections: ['OBS Connection', 'Tail 2 capture & flip books'] },
  { id: 'camera', label: 'Camera', sections: ['OBSBOT Camera', 'Xbox Controller', 'Auto Director', 'Voice Control', 'Shot Recorder'] },
  { id: 'media', label: 'Import & Media', sections: ['AI / Document Import', 'R2 / Storage'] },
  { id: 'network', label: 'Network', sections: ['Tablet Display', 'Operator Chat'] },
  { id: 'tools', label: 'Tools', sections: ['Stream Deck Plugin'] },
]
function tabForSection(title: string): string {
  for (const t of SETTINGS_TABS) {
    if (t.sections.some((s) => title.startsWith(s) || s.startsWith(title))) return t.id
  }
  return 'general'
}

export function Settings() {
  const { settings, setSettings, setShowSettings } = useStore()
  const [activeTab, setActiveTab] = useState<string>('general')

  // Tabbed Settings: show only the active tab's .settings-group sections. Reads
  // each group's title and matches via tabForSection. Re-runs on tab/settings
  // change (settings change can add/remove conditional sections).
  useEffect(() => {
    const root = document.querySelector('.settings-body')
    if (!root) return
    root.querySelectorAll<HTMLElement>('.settings-group').forEach((g) => {
      const title = (g.querySelector('.settings-group-title')?.textContent || '').trim()
      g.style.display = tabForSection(title) === activeTab ? '' : 'none'
    })
  }, [activeTab, settings])

  const [httpPort, setHttpPort] = useState(19080)
  const [wsPort, setWsPort] = useState(19081)
  const [apiKey, setApiKey] = useState('')
  const [geminiKey, setGeminiKey] = useState('')

  // OBS connection
  const [obsHost, setObsHost] = useState('127.0.0.1')
  const [obsPort, setObsPort] = useState(4455)
  const [obsPassword, setObsPassword] = useState('')
  const [obsConnected, setObsConnected] = useState(false)
  const [obsError, setObsError] = useState('')

  // OBSBOT camera host (IP). Empty = camera integration OFF (no-op on fire).
  const [cameraHost, setCameraHost] = useState('')
  // OBSBOT camera — additive controls (defaults = current OFF behaviour).
  const [cameraAutoMode, setCameraAutoMode] = useState(false)
  const [cameraFramingMode, setCameraFramingMode] = useState<'recital' | 'competition'>('recital')
  const [cameraPort, setCameraPort] = useState(80)

  // Xbox controller / joystick calibration
  const [stickMaxSpeed, setStickMaxSpeed] = useState(30)
  const [stickDeadzone, setStickDeadzone] = useState(0.12)
  const [stickExpo, setStickExpo] = useState(0.6)
  const [xboxInvertVertical, setXboxInvertVertical] = useState(false)
  const [xboxMap, setXboxMap] = useState<Record<string, string>>({})
  const singlePtz = !settings?.cameraHost2?.trim()
  const [adScenes, setAdScenes] = useState<string[]>([])
  const [adMin, setAdMin] = useState(6)
  const [adMax, setAdMax] = useState(14)
  const [adTimes, setAdTimes] = useState<NonNullable<AutoDirectorConfig['sceneTimes']>>({})
  const [adOrder, setAdOrder] = useState<'sequence' | 'weighted'>('sequence')
  const [adTrans, setAdTrans] = useState('')
  const [adTransMs, setAdTransMs] = useState<number | ''>('')
  const [adBeat, setAdBeat] = useState(true)
  const [obsTransitions, setObsTransitions] = useState<string[]>([])
  const [obsScenes, setObsScenes] = useState<string[]>([])
  useEffect(() => { void window.api.obsSceneNames().then(setObsScenes) }, [])
  useEffect(() => { void window.api.obsTransitionNames().then(setObsTransitions) }, [])

  // R2 / Storage
  const [r2Endpoint, setR2Endpoint] = useState('')
  const [r2AccessKeyId, setR2AccessKeyId] = useState('')
  const [r2SecretAccessKey, setR2SecretAccessKey] = useState('')
  const [r2Bucket, setR2Bucket] = useState('streamstage-galleries')

  // WiFi Display (tablet stream)
  const [monitors, setMonitors] = useState<MonitorInfo[]>([])
  const [wifi, setWifi] = useState<WifiDisplaySettings>(DEFAULT_WIFI_DISPLAY)
  const [wifiRunning, setWifiRunning] = useState(false)
  const [wifiError, setWifiError] = useState('')

  // Wi-Fi Direct (no-router) hotspot mode
  const [directActive, setDirectActive] = useState(false)
  const [directSsid, setDirectSsid] = useState('')
  const [directPass, setDirectPass] = useState('')
  const [directQr, setDirectQr] = useState('')
  const [directBusy, setDirectBusy] = useState(false)
  const [directError, setDirectError] = useState('')
  const [directExpanded, setDirectExpanded] = useState(false)

  // EXPERIMENTAL / UNVERIFIED — true Wi-Fi Direct P2P (host advertiser scaffold).
  // Separate from the Direct hotspot panel above. Known-fragile, no native helper.
  const [p2pActive, setP2pActive] = useState(false)
  const [p2pStatus, setP2pStatus] = useState('')
  const [p2pBusy, setP2pBusy] = useState(false)
  const [p2pError, setP2pError] = useState('')
  const [p2pExpanded, setP2pExpanded] = useState(false)

  // EXPERIMENTAL / UNVERIFIED — Option 2 "BLE auto-advertise" no-router pairing.
  // Advertises the SAME hotspot creds the QR path uses; tablet lists the host
  // over BLE with no QR scan. Lives inside the Direct panel; does not disturb QR.
  const [bleActive, setBleActive] = useState(false)
  const [bleBusy, setBleBusy] = useState(false)
  const [bleError, setBleError] = useState('')

  // Operator chat (Supabase Realtime, off by default)
  const [chatUrl, setChatUrl] = useState('')
  const [chatKey, setChatKey] = useState('')
  const [chatEventId, setChatEventId] = useState('')
  const [chatEnabled, setChatEnabled] = useState(false)

  // Settings backups
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [backupMsg, setBackupMsg] = useState('')
  const [update, setUpdate] = useState<Awaited<ReturnType<typeof window.api.updateCheck>> | null>(null)
  const [updateBusy, setUpdateBusy] = useState(false)
  useEffect(() => { void window.api.updateCheck().then(setUpdate).catch(() => {}) }, [])
  async function handleInstallUpdate() {
    if (!window.confirm('Install the update now? BroadcastBuddy closes, swaps in the new version and reopens (about 10 s). The tablet picture and overlays drop while it restarts.')) return
    setUpdateBusy(true)
    try { setUpdate(await window.api.updateInstall()) } finally { setUpdateBusy(false) }
  }

  // Global hotkeys
  const [hotkeys, setHotkeys] = useState<HotkeyConfig>(DEFAULT_HOTKEYS)

  useEffect(() => {
    if (settings) {
      setHttpPort(settings.server.httpPort)
      setWsPort(settings.server.wsPort)
      setApiKey(settings.deepseekApiKey)
      setGeminiKey(settings.geminiApiKey || '')
      if (settings.obsConnection) {
        setObsHost(settings.obsConnection.host)
        setObsPort(settings.obsConnection.port)
        setObsPassword(settings.obsConnection.password)
      }
      if (settings.r2Config) {
        setR2Endpoint(settings.r2Config.endpoint || '')
        setR2AccessKeyId(settings.r2Config.accessKeyId || '')
        setR2SecretAccessKey(settings.r2Config.secretAccessKey || '')
        setR2Bucket(settings.r2Config.bucket || 'streamstage-galleries')
      }
      if (settings.wifiDisplay) {
        setWifi(settings.wifiDisplay)
      }
      if (settings.chatConfig) {
        setChatUrl(settings.chatConfig.supabaseUrl || '')
        setChatKey(settings.chatConfig.supabaseAnonKey || '')
        setChatEventId(settings.chatConfig.eventId || '')
        setChatEnabled(!!settings.chatConfig.enabled)
      }
      if (settings.hotkeys) setHotkeys({ ...DEFAULT_HOTKEYS, ...settings.hotkeys })
      setCameraHost(settings.cameraHost || '')
      setCameraAutoMode(settings.cameraAutoMode === true)
      setCameraFramingMode(settings.cameraFramingMode === 'competition' ? 'competition' : 'recital')
      setCameraPort(typeof settings.cameraPort === 'number' ? settings.cameraPort : 80)
      setStickMaxSpeed(typeof settings.cameraStickMaxSpeed === 'number' ? settings.cameraStickMaxSpeed : 30)
      setStickDeadzone(typeof settings.cameraJoystickDeadzone === 'number' ? settings.cameraJoystickDeadzone : 0.12)
      setStickExpo(typeof settings.cameraExpo === 'number' ? settings.cameraExpo : 0.6)
      setXboxInvertVertical(settings.xboxInvertVertical === true)
      setXboxMap(settings.xboxButtonMap ?? {})
      setAdScenes(settings.autoDirector?.scenes ?? [])
      setAdMin(settings.autoDirector?.minShotSec ?? 6)
      setAdMax(settings.autoDirector?.maxShotSec ?? 14)
      setAdTimes(settings.autoDirector?.sceneTimes ?? {})
      setAdOrder(settings.autoDirector?.order ?? 'sequence')
      setAdTrans(settings.autoDirector?.transition ?? '')
      setAdTransMs(settings.autoDirector?.transitionMs ?? '')
      setAdBeat(settings.autoDirector?.beatSnap !== false)
    }
    checkObsStatus()
    refreshMonitors()
    refreshWifiStatus()
    refreshDirectStatus()
    refreshBleStatus()
    refreshBackups()
  }, [settings])

  async function refreshBackups() {
    try {
      const list = await window.api.backupList()
      setBackups(list as BackupInfo[])
    } catch { /* ignore */ }
  }

  async function handleBackupNow() {
    const res = await window.api.backupNow()
    setBackupMsg(res?.ok ? `Backed up → ${res.file}` : `Backup failed: ${res?.error ?? 'unknown'}`)
    refreshBackups()
  }

  async function handleBackupRestore(file: string) {
    const res = await window.api.backupRestore(file)
    setBackupMsg(res?.ok ? `Restored ${file} — restart BroadcastBuddy to apply` : `Restore failed: ${res?.error ?? 'unknown'}`)
    refreshBackups()
  }

  function fmtBackupTime(iso: string): string {
    try {
      return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    } catch {
      return iso
    }
  }

  async function refreshMonitors() {
    try {
      const m = await window.api.wifiDisplayGetMonitors()
      setMonitors(m || [])
    } catch {
      setMonitors([])
    }
  }

  async function refreshWifiStatus() {
    try {
      const s = await window.api.wifiDisplayStatus()
      setWifiRunning(!!s?.running)
    } catch {
      setWifiRunning(false)
    }
  }

  function updateWifi(patch: Partial<WifiDisplaySettings>) {
    setWifi((prev) => ({ ...prev, ...patch }))
  }

  async function handleWifiStart() {
    setWifiError('')
    // Persist settings first so the service reads the latest values.
    await window.api.settingsSet('wifiDisplay', wifi)
    const result = await window.api.wifiDisplayStart()
    if (result && (result as { error?: string }).error) {
      setWifiError((result as { error?: string }).error || 'Start failed')
      setWifiRunning(false)
    } else {
      setWifiRunning(!!(result as { running?: boolean }).running)
    }
  }

  async function handleWifiStop() {
    setWifiError('')
    await window.api.wifiDisplayStop()
    setWifiRunning(false)
  }

  async function handleWifiPingTablet() {
    try {
      await window.api.wifiDisplayPingTablet()
    } catch {}
  }

  async function applyDirectStatus(s: { active: boolean; ssid: string; passphrase: string; qrPayload?: string; error?: string }) {
    setDirectActive(!!s.active)
    setDirectSsid(s.ssid || '')
    setDirectPass(s.passphrase || '')
    setDirectError(s.error || '')
    if (s.active && s.qrPayload) {
      try {
        const url = await QRCode.toDataURL(s.qrPayload, { margin: 1, width: 220 })
        setDirectQr(url)
      } catch {
        setDirectQr('')
      }
    } else {
      setDirectQr('')
    }
  }

  async function refreshDirectStatus() {
    try {
      const s = await window.api.directModeStatus()
      await applyDirectStatus(s)
    } catch {
      setDirectActive(false)
    }
  }

  async function handleDirectStart() {
    setDirectBusy(true)
    setDirectError('')
    try {
      const s = await window.api.directModeStart()
      await applyDirectStatus(s)
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : 'Start failed')
      setDirectActive(false)
    } finally {
      setDirectBusy(false)
    }
  }

  async function handleDirectStop() {
    setDirectBusy(true)
    setDirectError('')
    try {
      const s = await window.api.directModeStop()
      await applyDirectStatus(s)
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : 'Stop failed')
    } finally {
      setDirectBusy(false)
    }
  }

  // EXPERIMENTAL / UNVERIFIED — Option 2 "BLE auto-advertise" no-router pairing.
  async function refreshBleStatus() {
    try {
      const s = await window.api.bleAdvertiseStatus()
      setBleActive(!!s.active)
      setBleError(s.error || '')
    } catch {
      setBleActive(false)
    }
  }

  async function handleBleStart() {
    setBleBusy(true)
    setBleError('')
    try {
      const s = await window.api.bleAdvertiseStart()
      setBleActive(!!s.active)
      if (s.error) setBleError(s.error)
    } catch (err) {
      setBleError(err instanceof Error ? err.message : 'Start failed')
      setBleActive(false)
    } finally {
      setBleBusy(false)
    }
  }

  async function handleBleStop() {
    setBleBusy(true)
    setBleError('')
    try {
      const s = await window.api.bleAdvertiseStop()
      setBleActive(!!s.active)
      if (s.error) setBleError(s.error)
    } catch (err) {
      setBleError(err instanceof Error ? err.message : 'Stop failed')
    } finally {
      setBleBusy(false)
    }
  }

  // EXPERIMENTAL / UNVERIFIED — true Wi-Fi Direct P2P (host advertiser scaffold).
  async function handleP2pStart() {
    setP2pBusy(true)
    setP2pError('')
    try {
      const s = await window.api.wifiDirectP2PStart()
      setP2pActive(s.active)
      setP2pStatus(s.publisherStatus || '')
      if (s.error) setP2pError(s.error)
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Start failed')
      setP2pActive(false)
    } finally {
      setP2pBusy(false)
    }
  }

  async function handleP2pStop() {
    setP2pBusy(true)
    setP2pError('')
    try {
      const s = await window.api.wifiDirectP2PStop()
      setP2pActive(s.active)
      setP2pStatus(s.publisherStatus || '')
      if (s.error) setP2pError(s.error)
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Stop failed')
    } finally {
      setP2pBusy(false)
    }
  }

  async function checkObsStatus() {
    const status = await window.api.obsStatus()
    setObsConnected(status?.connected || false)
  }

  async function handleObsConnect() {
    setObsError('')
    const result = await window.api.obsConnect(obsHost, obsPort, obsPassword || undefined)
    if (result.connected) {
      setObsConnected(true)
      // Save connection settings
      await window.api.settingsSet('obsConnection', { host: obsHost, port: obsPort, password: obsPassword })
    } else {
      setObsError(result.error || 'Connection failed')
    }
  }

  async function handleObsDisconnect() {
    await window.api.obsDisconnect()
    setObsConnected(false)
  }

  async function handleSave() {
    await window.api.settingsSet('server', { httpPort, wsPort })
    await window.api.settingsSet('deepseekApiKey', apiKey)
    await window.api.settingsSet('geminiApiKey', geminiKey)
    await window.api.settingsSet('r2Config', { endpoint: r2Endpoint, accessKeyId: r2AccessKeyId, secretAccessKey: r2SecretAccessKey, bucket: r2Bucket })
    await window.api.settingsSet('wifiDisplay', wifi)
    await window.api.settingsSet('hotkeys', hotkeys)
    await window.api.settingsSet('cameraHost', cameraHost.trim())
    await window.api.settingsSet('cameraAutoMode', cameraAutoMode)
    await window.api.settingsSet('cameraFramingMode', cameraFramingMode)
    await window.api.settingsSet('cameraPort', cameraPort)
    await window.api.settingsSet('cameraStickMaxSpeed', Math.max(1, Math.min(178, stickMaxSpeed)))
    await window.api.settingsSet('cameraJoystickDeadzone', Math.max(0, Math.min(0.5, stickDeadzone)))
    await window.api.settingsSet('cameraExpo', Math.max(0, Math.min(1, stickExpo)))
    await window.api.settingsSet('xboxInvertVertical', xboxInvertVertical)
    await window.api.settingsSet('xboxButtonMap', xboxMap)
    const min = Math.max(1, Math.min(120, adMin))
    await window.api.settingsSet('autoDirector', { scenes: adScenes, minShotSec: min, maxShotSec: Math.max(min, Math.min(300, adMax)), sceneTimes: adTimes,
      order: adOrder, transition: adTrans, transitionMs: adTransMs === '' ? undefined : Math.max(0, Math.min(10000, adTransMs)), beatSnap: adBeat })
    await window.api.settingsSet('chatConfig', {
      supabaseUrl: chatUrl.trim(),
      supabaseAnonKey: chatKey.trim(),
      eventId: chatEventId.trim(),
      enabled: chatEnabled,
    })
    // (Re)init the chat bridge from the just-saved config. Connects when
    // enabled + configured, disconnects otherwise.
    try { await window.api.chatReconfigure() } catch { /* chat optional */ }
    const updated = await window.api.settingsGet()
    setSettings(updated)
    setShowSettings(false)
  }

  const adWeightSum = adScenes.reduce((sum, n) => sum + (adTimes[n]?.weight ?? 2), 0) || 1

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="settings-header">
        <h2>Settings</h2>
        <button className="btn btn-ghost" onClick={() => setShowSettings(false)}>
          Close
        </button>
      </div>
      <div className="settings-tabbar">
        {SETTINGS_TABS.map((t) => (
          <button
            key={t.id}
            className={`settings-tab${activeTab === t.id ? ' active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="settings-body" data-active-tab={activeTab}>
        <div className="settings-group">
          <div className="settings-group-title">Server</div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>HTTP Port</label>
            <input
              type="number"
              value={httpPort}
              onChange={(e) => setHttpPort(Number(e.target.value))}
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>WebSocket Port</label>
            <input
              type="number"
              value={wsPort}
              onChange={(e) => setWsPort(Number(e.target.value))}
            />
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
            Restart app after changing ports.
          </p>
          {/* OBS URLs (owner 2026-10-31: "Where do I get the browser source ... a button in settings to copy it") */}
          {([['Overlay', 'overlay', 'OBS browser source'], ['OBS Dock', 'dock', 'OBS → Docks → Custom Browser Docks'], ['Dock: LT', 'dock/lt', 'Lower third only'], ['Dock: Voice', 'dock/voice', 'Voice only'], ['Dock: Director', 'dock/director', 'Auto Director only']] as const).map(([label, path, hint]) => {
            const url = `http://127.0.0.1:${httpPort}/${path}`
            return (
              <div key={path} className="settings-field-inline" title={hint}>
                <label style={{ minWidth: 100 }}>{label}</label>
                <input readOnly value={url} onFocus={(e) => e.target.select()} style={{ width: 250 }} />
                <button className="btn btn-sm" onClick={(e) => { const b = e.currentTarget; void navigator.clipboard.writeText(url).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy' }, 1500) }) }}>Copy</button>
              </div>
            )
          })}
        </div>

        <div className="settings-group">
          <div className="settings-group-title">OBS Connection</div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Host</label>
            <input
              type="text"
              value={obsHost}
              onChange={(e) => setObsHost(e.target.value)}
              placeholder="127.0.0.1"
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Port</label>
            <input
              type="number"
              value={obsPort}
              onChange={(e) => setObsPort(Number(e.target.value))}
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Password</label>
            <input
              type="password"
              value={obsPassword}
              onChange={(e) => setObsPassword(e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            {obsConnected ? (
              <>
                <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 600 }}>Connected</span>
                <button className="btn btn-ghost btn-sm" onClick={handleObsDisconnect}>
                  Disconnect
                </button>
              </>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={handleObsConnect}>
                Connect to OBS
              </button>
            )}
          </div>
          {obsError && (
            <p style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }}>{obsError}</p>
          )}
          <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 4 }}>
            Enable OBS WebSocket in OBS: Tools &gt; WebSocket Server Settings.
            Notes will include recording timecodes when connected.
          </p>
        </div>

        {activeTab === 'obs' && <StationCapturePanel />}

        <div className="settings-group">
          <div className="settings-group-title">OBSBOT Camera (optional)</div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Camera Host</label>
            <input
              type="text"
              value={cameraHost}
              onChange={(e) => setCameraHost(e.target.value)}
              placeholder="e.g. 192.168.88.10 (leave blank to disable)"
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Auto Mode</label>
            <input
              type="checkbox"
              checked={cameraAutoMode}
              onChange={(e) => setCameraAutoMode(e.target.checked)}
            />
            <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 6 }}>
              Auto-frame on routine fire (uses {(cameraHost || '').trim() || '192.168.88.10'})
            </span>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Framing Mode</label>
            <select
              value={cameraFramingMode}
              onChange={(e) =>
                setCameraFramingMode(e.target.value === 'competition' ? 'competition' : 'recital')
              }
            >
              <option value="recital">Recital (wide floor)</option>
              <option value="competition">Competition (tighter)</option>
            </select>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Camera Port</label>
            <input
              type="number"
              value={cameraPort}
              onChange={(e) => setCameraPort(Number(e.target.value) || 80)}
              placeholder="80"
              style={{ maxWidth: 100 }}
            />
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 4 }}>
            Turn Auto Mode on to auto-frame on routine fire — the camera defaults to
            192.168.88.10 over USB, so no IP is needed. Set a Camera Host only to
            override that address. Leave Auto Mode off and Host blank to disable the
            camera entirely.
          </p>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Xbox Controller (joystick calibration)</div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Max Speed</label>
            <input
              type="range"
              min={1}
              max={178}
              step={1}
              value={stickMaxSpeed}
              onChange={(e) => setStickMaxSpeed(Number(e.target.value))}
              style={{ flex: 1 }}
            />
            <span style={{ fontSize: 11, minWidth: 70, textAlign: 'right' }}>
              {stickMaxSpeed} (~{Math.round(stickMaxSpeed * 0.78)}°/s)
            </span>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Deadzone</label>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.01}
              value={stickDeadzone}
              onChange={(e) => setStickDeadzone(Number(e.target.value))}
              style={{ flex: 1 }}
            />
            <span style={{ fontSize: 11, minWidth: 70, textAlign: 'right' }}>{stickDeadzone.toFixed(2)}</span>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Expo Curve</label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={stickExpo}
              onChange={(e) => setStickExpo(Number(e.target.value))}
              style={{ flex: 1 }}
            />
            <span style={{ fontSize: 11, minWidth: 70, textAlign: 'right' }}>{stickExpo.toFixed(2)}</span>
          </div>
          {singlePtz && (
            <>
              <label className="settings-field-inline">
                <input type="checkbox" checked={xboxInvertVertical} onChange={(e) => setXboxInvertVertical(e.target.checked)} />
                Invert vertical tilt on the left stick
              </label>
              <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 4 }}>
                Both sticks pan. Left stick up/down tilts. Right stick up/down zooms in/out. Start toggles Auto.
                A, B, X and Y recall presets 1–4.
              </p>
            </>
          )}
          <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 4 }}>
            Max Speed sets the default gimbal speed. Higher Expo makes small movements gentler.
            {singlePtz && settings?.xboxMotionSpeeds && ' The OBS dock has separate pan and tilt speeds set for this gamepad.'}
            {' Changes apply once saved.'}
          </p>
          {!singlePtz && <div style={{ fontWeight: 600, fontSize: 12, marginTop: 10 }}>Button assignments</div>}
          {!singlePtz && XBOX_BUTTONS.map((b) => (
            <div className="settings-field-inline" key={b.index}>
              <label style={{ minWidth: 130 }}>{b.name}</label>
              <select
                value={xboxMap[b.index] ?? b.def}
                onChange={(e) => setXboxMap({ ...xboxMap, [b.index]: e.target.value })}
                style={{ flex: 1 }}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={`preset:${n}`}>Preset {n}</option>)}
                {(settings?.recordedMoves ?? []).map((m) => (
                  <option key={m.id} value={`move:${m.id}`}>Shot: {m.label || `Move ${m.id}`}</option>
                ))}
                <option value="cycleMoves">Cycle all shots (start/stop)</option>
                <option value="autoDirector">Auto Director on/off</option>
                <option value="home">Home (wide)</option>
                <option value="ai">Auto / Manual toggle</option>
                <option value="record">Record shot start/stop</option>
                <option value="trackSpeed">Cycle tracking speed</option>
                <option value="axisLock">Cycle stick axis lock</option>
                <option value="none">Nothing</option>
              </select>
            </div>
          ))}
          {!singlePtz && (
            <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 4 }}>
              Left stick pans and tilts camera 1; right stick pans and tilts camera 2.
              LB/RB/LT/RT control zoom. Saved recorded shots are listed as &quot;Shot:&quot; choices.
            </p>
          )}
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Auto Director</div>
          <p className="ad-intro">
            Cuts OBS program between the scenes in rotation; the tablet counts down to each cut on the next
            camera&apos;s tile. Any cut you make yourself turns it off — turn it back on with the hotkey or an Xbox button.
          </p>

          <div className="ad-block">
            <div className="ad-block-title">Rotation</div>
            <div className="ad-seg" role="radiogroup" aria-label="Order">
              <button type="button" className={adOrder === 'sequence' ? 'active' : ''} aria-pressed={adOrder === 'sequence'} onClick={() => setAdOrder('sequence')}>In order</button>
              <button type="button" className={adOrder === 'weighted' ? 'active' : ''} aria-pressed={adOrder === 'weighted'} onClick={() => setAdOrder('weighted')}>Weighted random</button>
            </div>
            <p className="ad-hint">
              {adOrder === 'sequence'
                ? 'Runs through the scenes top to bottom in the order you switched them on, then starts over.'
                : 'Picks the next scene at random by How often — an Often scene comes up about three times as much as a Rarely one. Never repeats the scene that is live.'}
            </p>
            <div className="ad-strip" aria-label="Rotation preview">
              {adScenes.length === 0 && <span className="ad-hint">Switch on at least two scenes below.</span>}
              {adScenes.map((name, i) => {
                const missing = obsScenes.length > 0 && !obsScenes.includes(name)
                const w = adTimes[name]?.weight ?? 2
                const share = adOrder === 'weighted' ? Math.round((100 * w) / adWeightSum) : 0
                return (
                  <span key={name} className="ad-strip-item">
                    {i > 0 && adOrder === 'sequence' && <span className="ad-arrow">→</span>}
                    <span className={`ad-pill${missing ? ' missing' : ''}`} title={missing ? 'Not in OBS right now' : undefined}>
                      {name}{adOrder === 'weighted' && <b>{share}%</b>}
                    </span>
                  </span>
                )
              })}
              {adScenes.length > 1 && adOrder === 'sequence' && <span className="ad-arrow" title="then starts over">↻</span>}
            </div>
          </div>

          <div className="ad-block">
            <div className="ad-block-title">
              Scenes
              <span className="ad-block-sub">{adOrder === 'weighted' ? 'How often applies in Weighted random' : 'How often only matters in Weighted random'}</span>
            </div>
            {obsScenes.length === 0 ? (
              <div className="ad-empty">
                <b>OBS isn&apos;t connected</b>, so its scenes can&apos;t be listed. Connect it under the OBS tab, then come back here.
                {adScenes.length > 0 && <> Your saved rotation above is kept and still runs when OBS is back.</>}
              </div>
            ) : obsScenes.map((name) => {
              const t = adTimes[name] ?? {}
              const on = adScenes.includes(name)
              const setT = (k: 'min' | 'max', v: string) =>
                setAdTimes({ ...adTimes, [name]: { ...t, [k]: v === '' ? undefined : Math.max(1, Math.min(300, Number(v))) } })
              const setO = (patch: { weight?: number; transition?: string }) => setAdTimes({ ...adTimes, [name]: { ...t, ...patch } })
              const weight = t.weight ?? 2
              return (
                <div key={name} className={`ad-scene${on ? ' on' : ''}`}>
                  <div className="ad-scene-head">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={`${name} in rotation`}
                      className={`ad-switch${on ? ' on' : ''}`}
                      onClick={() => setAdScenes(on ? adScenes.filter((s) => s !== name) : [...adScenes, name])}
                    >
                      {on ? 'ON' : 'OFF'}
                    </button>
                    <span className="ad-scene-name">{name}</span>
                    <div className={`ad-seg small${adOrder !== 'weighted' ? ' muted' : ''}`} role="radiogroup" aria-label={`${name} how often`} title={adOrder !== 'weighted' ? 'Switch Rotation to Weighted random to use this' : undefined}>
                      {([[1, 'Rarely'], [2, 'Normal'], [3, 'Often']] as const).map(([v, label]) => (
                        <button key={v} type="button" className={weight === v ? 'active' : ''} aria-pressed={weight === v} disabled={!on || adOrder !== 'weighted'} onClick={() => setO({ weight: v })}>{label}</button>
                      ))}
                    </div>
                  </div>
                  {on && (
                    <div className="ad-scene-body">
                      <span className="ad-lbl">Hold</span>
                      <input type="number" min={1} max={300} placeholder={String(adMin)} aria-label={`${name} min seconds`} value={t.min ?? ''} onChange={(e) => setT('min', e.target.value)} className="ad-num" />
                      <span className="ad-dash">–</span>
                      <input type="number" min={1} max={300} placeholder={String(adMax)} aria-label={`${name} max seconds`} value={t.max ?? ''} onChange={(e) => setT('max', e.target.value)} className="ad-num" />
                      <span className="ad-unit">s</span>
                      <span className="ad-lbl">Cut in with</span>
                      <select aria-label={`${name} transition`} value={t.transition ?? ''} onChange={(e) => setO({ transition: e.target.value || undefined })} className="ad-select">
                        <option value="">Default ({adTrans || 'OBS selection'})</option>
                        {t.transition && !obsTransitions.includes(t.transition) && <option value={t.transition}>{t.transition}</option>}
                        {obsTransitions.map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="ad-block">
            <div className="ad-block-title">
              Defaults
              <span className="ad-block-sub">used wherever a scene above is left blank</span>
            </div>
            <div className="ad-row">
              <span className="ad-lbl wide">Hold each shot</span>
              <input type="number" min={1} max={120} aria-label="Default min seconds" value={adMin} onChange={(e) => setAdMin(Number(e.target.value))} className="ad-num" />
              <span className="ad-dash">–</span>
              <input type="number" min={1} max={300} aria-label="Default max seconds" value={adMax} onChange={(e) => setAdMax(Number(e.target.value))} className="ad-num" />
              <span className="ad-unit">s</span>
              <span className="ad-hint">random length in that range</span>
            </div>
            <div className="ad-row">
              <span className="ad-lbl wide">Transition</span>
              <select aria-label="Default transition" value={adTrans} onChange={(e) => setAdTrans(e.target.value)} className="ad-select">
                <option value="">Whatever OBS has selected</option>
                {adTrans && !obsTransitions.includes(adTrans) && <option value={adTrans}>{adTrans}</option>}
                {obsTransitions.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <input type="number" min={0} max={10000} placeholder="OBS default" aria-label="Transition length ms" value={adTransMs} onChange={(e) => setAdTransMs(e.target.value === '' ? '' : Number(e.target.value))} className="ad-num ms" />
              <span className="ad-unit">ms</span>
            </div>
            <div className="ad-row">
              <span className="ad-lbl wide">Beat snap</span>
              <button type="button" role="switch" aria-checked={adBeat} aria-label="Snap cuts to the beat" className={`ad-switch${adBeat ? ' on' : ''}`} onClick={() => setAdBeat(!adBeat)}>{adBeat ? 'ON' : 'OFF'}</button>
              <span className="ad-hint">a beat can pull a cut up to 0.4 s early</span>
            </div>
          </div>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Voice Control</div>
          <VoicePanel />
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Shot Recorder</div>
          <ShotRecorderPanel />
        </div>

        <div className="settings-group">
          <div className="settings-group-title">AI / Document Import</div>
          <div className="settings-field">
            <label>DeepSeek API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
            />
          </div>
          <div className="settings-field">
            <label>Gemini API Key</label>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIza..."
            />
            <p style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
              Used for Gallery Builder video analysis
            </p>
          </div>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">R2 / Storage (Gallery Photos)</div>
          <div className="settings-field">
            <label>R2 Endpoint</label>
            <input
              type="text"
              value={r2Endpoint}
              onChange={(e) => setR2Endpoint(e.target.value)}
              placeholder="https://xxxxx.r2.cloudflarestorage.com"
            />
          </div>
          <div className="settings-field">
            <label>Access Key ID</label>
            <input
              type="text"
              value={r2AccessKeyId}
              onChange={(e) => setR2AccessKeyId(e.target.value)}
              placeholder="R2 access key"
            />
          </div>
          <div className="settings-field">
            <label>Secret Access Key</label>
            <input
              type="password"
              value={r2SecretAccessKey}
              onChange={(e) => setR2SecretAccessKey(e.target.value)}
              placeholder="R2 secret key"
            />
          </div>
          <div className="settings-field">
            <label>Bucket</label>
            <input
              type="text"
              value={r2Bucket}
              onChange={(e) => setR2Bucket(e.target.value)}
              placeholder="streamstage-galleries"
            />
          </div>
          <p style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
            Photos upload direct to R2 — CC API is metadata only
          </p>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Tablet Display (WiFi)</div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
            Stream a monitor to a wireless tablet via wifi-display-server. Touch input on
            the tablet controls the PC. Pair with the CSController APK.
          </p>
          <div className="settings-field">
            <label>Monitor</label>
            <select
              value={wifi.monitorIndex ?? ''}
              onChange={(e) => updateWifi({ monitorIndex: e.target.value === '' ? null : parseInt(e.target.value) })}
            >
              <option value="">Select monitor...</option>
              {monitors.map((m, i) => (
                <option key={m.id} value={i}>
                  {m.label || `Display ${i + 1}`} ({m.width}x{m.height})
                </option>
              ))}
            </select>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Bitrate (kbps)</label>
            <input
              type="number"
              min={1000}
              max={10000}
              step={500}
              value={wifi.bitrate}
              onChange={(e) => updateWifi({ bitrate: parseInt(e.target.value) || 3000 })}
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>FPS</label>
            <select
              value={wifi.fps}
              onChange={(e) => updateWifi({ fps: parseInt(e.target.value) })}
            >
              <option value={15}>15</option>
              <option value={24}>24</option>
              <option value={30}>30</option>
              <option value={60}>60</option>
            </select>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Encoder</label>
            <select
              value={wifi.encoder ?? 'openh264'}
              onChange={(e) => updateWifi({ encoder: e.target.value as 'openh264' | 'hevc-nvenc' })}
            >
              <option value="openh264">H.264 (OpenH264)</option>
              <option value="hevc-nvenc">H.265/HEVC (NVENC)</option>
            </select>
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Client IP</label>
            <input
              type="text"
              value={wifi.clientIp || ''}
              placeholder="broadcast (leave empty)"
              onChange={(e) => updateWifi({ clientIp: e.target.value || null })}
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Video Port</label>
            <input
              type="number"
              value={wifi.videoPort}
              onChange={(e) => updateWifi({ videoPort: parseInt(e.target.value) || 5000 })}
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Touch Port</label>
            <input
              type="number"
              value={wifi.touchPort}
              onChange={(e) => updateWifi({ touchPort: parseInt(e.target.value) || 5001 })}
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Auto-start</label>
            <input
              type="checkbox"
              checked={wifi.autoStart}
              onChange={(e) => updateWifi({ autoStart: e.target.checked })}
            />
            <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 8 }}>
              Start tablet stream when BroadcastBuddy launches
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            {wifiRunning ? (
              <>
                <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 600 }}>Running</span>
                <button className="btn btn-ghost btn-sm" onClick={handleWifiStop}>Stop</button>
                <button className="btn btn-ghost btn-sm" onClick={handleWifiPingTablet}>Ping Tablet</button>
              </>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={handleWifiStart}>
                Start Streaming
              </button>
            )}
          </div>
          {wifiError && (
            <p style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }}>{wifiError}</p>
          )}
        </div>

        <div className="settings-group">
          <div
            className="settings-group-title"
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            onClick={() => setDirectExpanded((v) => !v)}
          >
            <span style={{ fontSize: 10 }}>{directExpanded ? '▼' : '▶'}</span>
            Direct (No-Router) Mode
            {directActive && (
              <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 600, marginLeft: 6 }}>Active</span>
            )}
          </div>
          {directExpanded && (
            <>
              <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                Turn this PC into a Wi-Fi hotspot so a tablet can join with no router. Once the
                tablet is on the hotspot, normal tablet discovery + streaming take over. Windows only.
              </p>
              <div className="settings-field-inline">
                <label style={{ minWidth: 130 }}>Enable Direct Mode</label>
                <input
                  type="checkbox"
                  checked={directActive}
                  disabled={directBusy}
                  onChange={(e) => (e.target.checked ? handleDirectStart() : handleDirectStop())}
                />
                {directBusy && (
                  <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 8 }}>Working…</span>
                )}
              </div>
              {directActive && (
                <div style={{ marginTop: 8 }}>
                  <div className="settings-field-inline">
                    <label style={{ minWidth: 130 }}>Network (SSID)</label>
                    <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{directSsid || '—'}</span>
                  </div>
                  <div className="settings-field-inline">
                    <label style={{ minWidth: 130 }}>Password</label>
                    <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{directPass || '—'}</span>
                  </div>
                  {directQr && (
                    <div style={{ marginTop: 8 }}>
                      <p style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 4 }}>
                        Scan with the tablet to join + connect:
                      </p>
                      <img
                        src={directQr}
                        alt="Direct mode QR"
                        style={{ width: 220, height: 220, background: '#fff', borderRadius: 4 }}
                      />
                    </div>
                  )}

                  {/* EXPERIMENTAL / UNVERIFIED — Option 2 BLE auto-advertise.
                      Broadcasts the SAME creds the QR encodes so the tablet can
                      list this host with no QR scan. Does not affect the QR above. */}
                  <div style={{ marginTop: 12, paddingTop: 8, borderTop: '1px solid var(--border, #333)' }}>
                    <div className="settings-field-inline">
                      <label style={{ minWidth: 130 }}>BLE auto-advertise (experimental)</label>
                      <input
                        type="checkbox"
                        checked={bleActive}
                        disabled={bleBusy}
                        onChange={(e) => (e.target.checked ? handleBleStart() : handleBleStop())}
                      />
                      {bleActive && (
                        <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 600, marginLeft: 8 }}>Advertising</span>
                      )}
                      {bleBusy && (
                        <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 8 }}>Working…</span>
                      )}
                    </div>
                    <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>
                      Unverified — Bluetooth peripheral support varies by adapter. Lets the
                      tablet find this host over BLE with no QR scan.
                    </p>
                    {bleError && (
                      <p style={{ fontSize: 11, color: '#ef4444', marginTop: 2 }}>{bleError}</p>
                    )}
                  </div>
                </div>
              )}
              {directError && (
                <p style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }}>{directError}</p>
              )}
            </>
          )}
        </div>

        {/* ── EXPERIMENTAL / UNVERIFIED: true Wi-Fi Direct P2P ──────────────
            Host advertiser is a SCAFFOLD ONLY (no native helper for full
            connection handling). Separate from the Direct hotspot panel above.
            Collapsed by default. Known-fragile, not verified. */}
        <div className="settings-group">
          <div
            className="settings-group-title"
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            onClick={() => setP2pExpanded((v) => !v)}
          >
            <span style={{ fontSize: 10 }}>{p2pExpanded ? '▼' : '▶'}</span>
            Wi-Fi Direct P2P (experimental, incomplete)
            {p2pActive && (
              <span style={{ fontSize: 11, color: '#eab308', fontWeight: 600, marginLeft: 6 }}>Advertising</span>
            )}
          </div>
          {p2pExpanded && (
            <>
              <p style={{ fontSize: 11, color: '#eab308' }}>
                EXPERIMENTAL / UNVERIFIED. This starts a true Wi-Fi Direct (Wi-Fi P2P)
                advertisement so an Android tablet can discover this PC with no router and
                no Mobile Hotspot. It is a SCAFFOLD ONLY — the host advertisement cannot
                survive on its own and full peer-connection / socket handling needs a native
                helper that is not built. Treat as a tech preview; it is not known to work.
                Windows only.
              </p>
              <div className="settings-field-inline">
                <label style={{ minWidth: 130 }}>Enable P2P Advertise</label>
                <input
                  type="checkbox"
                  checked={p2pActive}
                  disabled={p2pBusy}
                  onChange={(e) => (e.target.checked ? handleP2pStart() : handleP2pStop())}
                />
                {p2pBusy && (
                  <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 8 }}>Working…</span>
                )}
              </div>
              {p2pActive && (
                <div className="settings-field-inline" style={{ marginTop: 8 }}>
                  <label style={{ minWidth: 130 }}>Publisher Status</label>
                  <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{p2pStatus || '—'}</span>
                </div>
              )}
              {p2pError && (
                <p style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }}>{p2pError}</p>
              )}
            </>
          )}
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Operator Chat (Supabase Realtime)</div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
            Realtime chat between operators (control room ↔ booth) with the ability
            to pin a message as an on-screen lower-third. Off until configured.
            Requires a Supabase project with a <code>chat_messages</code> table
            (schema documented in chatBridge.ts).
          </p>
          <div className="settings-field">
            <label>Supabase URL</label>
            <input
              type="text"
              value={chatUrl}
              onChange={(e) => setChatUrl(e.target.value)}
              placeholder="https://xxxxx.supabase.co"
            />
          </div>
          <div className="settings-field">
            <label>Anon Key</label>
            <input
              type="password"
              value={chatKey}
              onChange={(e) => setChatKey(e.target.value)}
              placeholder="eyJ..."
            />
          </div>
          <div className="settings-field">
            <label>Event ID</label>
            <input
              type="text"
              value={chatEventId}
              onChange={(e) => setChatEventId(e.target.value)}
              placeholder="Scopes chat to one event"
            />
          </div>
          <div className="settings-field-inline">
            <label style={{ minWidth: 100 }}>Enable</label>
            <input
              type="checkbox"
              checked={chatEnabled}
              onChange={(e) => setChatEnabled(e.target.checked)}
            />
            <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 8 }}>
              Connect to Supabase chat when configured
            </span>
          </div>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Global Hotkeys</div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
            OS-level shortcuts that fire even when BroadcastBuddy is not focused.
            Use Electron accelerator strings (e.g. <code>F9</code>, <code>CommandOrControl+1</code>).
            Leave blank to unbind. Saved on "Save Settings".
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {([
              ['fireLowerThird', 'Fire lower third'],
              ['hideLowerThird', 'Hide lower third'],
              ['nextTrigger', 'Next trigger'],
              ['prevTrigger', 'Previous trigger'],
              ['toggleRecording', 'Toggle recording (OBS)'],
              ['saveReplay', 'Save replay (OBS)'],
              ['autoDirector', 'Auto Director on/off'],
              ['screenFlip', 'Stage screen: animation / live camera'],
            ] as Array<[keyof HotkeyConfig, string]>).map(([key, label]) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ flex: 1, fontSize: 12 }}>{label}</label>
                <input
                  type="text"
                  style={{ width: 160 }}
                  value={hotkeys[key]}
                  placeholder="unbound"
                  onChange={(e) => setHotkeys({ ...hotkeys, [key]: e.target.value.trim() })}
                />
              </div>
            ))}
          </div>
        </div>

        <StreamDeckPluginSection />

        <div className="settings-group">
          <div className="settings-group-title">App Updates</div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
            Running {update?.current.commit || 'dev build'}
            {update?.latest ? ` · latest ${update.latest.commit} (${new Date(update.latest.builtAt).toLocaleString()})` : ''}
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <button className="btn btn-ghost btn-sm" disabled={updateBusy} onClick={() => { setUpdateBusy(true); void window.api.updateCheck().then(setUpdate).finally(() => setUpdateBusy(false)) }}>Check for update</button>
            {update?.available && (
              <button className="btn btn-primary btn-sm" disabled={updateBusy} onClick={handleInstallUpdate}>
                {updateBusy ? 'Downloading…' : 'Install update'}
              </button>
            )}
            <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
              {update?.message || (update ? (update.available ? 'New version available' : 'Up to date') : 'Checking…')}
            </span>
          </div>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">Settings Backups</div>
          <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>
            Timestamped copies of your settings (trigger lists, overlay presets,
            CC / R2 config). Taken automatically on startup and hourly; the last 10
            are kept. Restoring overwrites current settings — restart to apply.
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={handleBackupNow}>Backup Now</button>
            <button className="btn btn-ghost btn-sm" onClick={refreshBackups}>Refresh</button>
            {backupMsg && <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{backupMsg}</span>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflowY: 'auto' }}>
            {backups.length === 0 ? (
              <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>No backups yet.</span>
            ) : (
              backups.map((b) => (
                <div key={b.file} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 11 }}>
                  <span>{fmtBackupTime(b.createdAt)} <span style={{ color: 'var(--text-dim)' }}>({(b.size / 1024).toFixed(1)} KB)</span></span>
                  <button className="btn btn-ghost btn-sm" onClick={() => handleBackupRestore(b.file)}>Restore</button>
                </div>
              ))
            )}
          </div>
        </div>

        <div style={{ marginTop: 8 }}>
          <button className="btn btn-primary" onClick={handleSave}>
            Save Settings
          </button>
        </div>
      </div>
    </div>
  )
}
