import { useState, useEffect } from 'react'
import type { StreamConfig, StreamState } from '../../shared/types'
import { IPC } from '../../shared/types'
import '../styles/streamInfo.css'

export function StreamInfoPanel() {
  const [config, setConfig] = useState<StreamConfig>({
    streamKey: '',
    rtmpUrl: '',
    viewingLink: '',
    embedCode: '',
    chatLink: '',
  })
  const [collapsed, setCollapsed] = useState(true)
  const [showKey, setShowKey] = useState(false)
  const [copied, setCopied] = useState('')
  const [obsStatus, setObsStatus] = useState<'idle' | 'pushing' | 'done' | 'error'>('idle')
  const [obsError, setObsError] = useState('')
  const [obsProfile, setObsProfile] = useState<string | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [streamBusy, setStreamBusy] = useState(false)
  const [streamErr, setStreamErr] = useState('')
  const [replayMsg, setReplayMsg] = useState('')

  useEffect(() => {
    window.api.streamConfigGet().then((c: StreamConfig | null) => {
      if (c) setConfig(c)
    })
    window.api.obsStreamStatus().then((s) => setStreaming(!!s?.streaming)).catch(() => {})
    const onStreamState = (p: unknown) => setStreaming(!!(p as StreamState)?.streaming)
    const onReplaySaved = () => {
      setReplayMsg('Replay saved')
      setTimeout(() => setReplayMsg(''), 2500)
    }
    window.api.on(IPC.OBS_STREAM_STATE_UPDATE, onStreamState)
    window.api.on(IPC.OBS_REPLAY_SAVED, onReplaySaved)
    window.api.on(IPC.STREAM_CONFIG_UPDATE, (data) => setConfig(data as StreamConfig))
    return () => {
      window.api.removeAllListeners(IPC.OBS_STREAM_STATE_UPDATE)
      window.api.removeAllListeners(IPC.OBS_REPLAY_SAVED)
      window.api.removeAllListeners(IPC.STREAM_CONFIG_UPDATE)
    }
  }, [])

  useEffect(() => {
    if (collapsed) return
    let showing = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh(): Promise<void> {
      const profile = await window.api.obsActiveProfile().catch(() => null)
      if (!showing) return
      setObsProfile(profile)
      timer = setTimeout(() => void refresh(), 2_000)
    }
    void refresh()
    return () => { showing = false; clearTimeout(timer) }
  }, [collapsed])

  async function toggleStream() {
    setStreamBusy(true)
    setStreamErr('')
    const r = streaming ? await window.api.obsStopStream() : await window.api.obsStartStream()
    if (!r?.success) setStreamErr(r?.error || 'Stream command failed')
    setStreamBusy(false)
  }

  async function saveReplay() {
    setStreamErr('')
    const r = await window.api.obsSaveReplay()
    if (!r?.success) setStreamErr(r?.error || 'Save replay failed')
  }

  function handleChange(field: keyof StreamConfig, value: string) {
    const updated = { ...config, [field]: value }
    setConfig(updated)
    window.api.streamConfigSet(updated)
  }

  function copyToClipboard(text: string, label: string) {
    navigator.clipboard.writeText(text)
    setCopied(label)
    setTimeout(() => setCopied(''), 1500)
  }

  async function pushToObs() {
    if (!config.rtmpUrl || !config.streamKey || !obsProfile) return
    setObsStatus('pushing')
    setObsError('')
    const result = await window.api.obsPushStreamKey(config.rtmpUrl, config.streamKey, obsProfile)
      .catch(() => ({ success: false, verified: false, error: 'Could not contact OBS.' }))
    if (result.verified) {
      setObsStatus('done')
      setTimeout(() => setObsStatus('idle'), 2000)
    } else {
      setObsStatus('error')
      setObsError(result?.error || 'Failed to push to OBS')
      setTimeout(() => setObsStatus('idle'), 3000)
    }
  }

  return (
    <div className={`panel-section${collapsed ? ' collapsed' : ''}`}>
      <div className="panel-section-title" onClick={() => setCollapsed(!collapsed)}>
        Stream Info
        <span className="chevron">{collapsed ? '\u25B8' : '\u25BE'}</span>
      </div>
      {!collapsed && (
        <div className="stream-info-panel">
          <div className="stream-field">
            <label>RTMP URL</label>
            <input
              type="text"
              value={config.rtmpUrl}
              onChange={(e) => handleChange('rtmpUrl', e.target.value)}
              placeholder="rtmp://..."
            />
          </div>

          <div className="stream-field">
            <label>Stream Key</label>
            <div className="stream-key-row">
              <input
                type={showKey ? 'text' : 'password'}
                value={config.streamKey}
                onChange={(e) => handleChange('streamKey', e.target.value)}
                placeholder="Enter stream key"
              />
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setShowKey(!showKey)}
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {/* Manual stream-key sync to OBS (with verified toast) */}
          <div className="stream-obs-push">
            <button
              className="btn btn-sm btn-primary"
              onClick={pushToObs}
              disabled={obsStatus === 'pushing' || streaming || !obsProfile || !config.rtmpUrl || !config.streamKey}
              title="Push the current stream key + RTMP to OBS and verify it landed"
            >
              {obsStatus === 'pushing' ? 'Syncing…'
                : obsStatus === 'done' ? '✓ Synced to OBS'
                : obsStatus === 'error' ? '✗ Sync failed'
                : 'Sync Key → OBS'}
            </button>
            <span className="stream-obs-hint">{obsProfile ? `OBS profile: ${obsProfile}` : 'Connect OBS to select a profile.'}</span>
            {obsStatus === 'error' && obsError && (
              <span className="stream-obs-hint" style={{ color: '#ef4444' }}>{obsError}</span>
            )}
          </div>

          {/* OBS stream control + replay buffer */}
          <div className="stream-obs-push">
            <button
              className={`btn btn-sm ${streaming ? 'btn-danger' : 'btn-primary'}`}
              onClick={toggleStream}
              disabled={streamBusy}
            >
              {streamBusy ? '…' : streaming ? 'Stop Stream' : 'Start Stream'}
            </button>
            <button className="btn btn-sm btn-ghost" onClick={saveReplay} disabled={streamBusy}>
              Save Replay
            </button>
            {streaming && <span className="stream-obs-hint" style={{ color: '#ef4444' }}>● LIVE</span>}
            {replayMsg && <span className="stream-obs-hint" style={{ color: '#22c55e' }}>{replayMsg}</span>}
            {streamErr && <span className="stream-obs-error">{streamErr}</span>}
            <span className="stream-obs-hint">Requires OBS connected (replay needs the buffer enabled)</span>
          </div>

          <div className="stream-field">
            <label>Viewing Link</label>
            <div className="stream-copy-row">
              <input
                type="text"
                value={config.viewingLink}
                onChange={(e) => handleChange('viewingLink', e.target.value)}
                placeholder="https://..."
              />
              {config.viewingLink && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => copyToClipboard(config.viewingLink, 'link')}
                >
                  {copied === 'link' ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>

          <div className="stream-field">
            <label>Embed Code</label>
            <div className="stream-copy-row">
              <textarea
                value={config.embedCode}
                onChange={(e) => handleChange('embedCode', e.target.value)}
                placeholder="<iframe ...>"
                rows={2}
              />
              {config.embedCode && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => copyToClipboard(config.embedCode, 'embed')}
                >
                  {copied === 'embed' ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>

          <div className="stream-field">
            <label>Chat Link</label>
            <div className="stream-copy-row">
              <input
                type="text"
                value={config.chatLink}
                onChange={(e) => handleChange('chatLink', e.target.value)}
                placeholder="https://..."
              />
              {config.chatLink && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => copyToClipboard(config.chatLink, 'chat')}
                >
                  {copied === 'chat' ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
