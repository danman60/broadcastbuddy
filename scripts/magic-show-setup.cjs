#!/usr/bin/env node
// Builds the SCREEN and REC Cam scenes in an OBS that is already open. Safe to run again.
//   node scripts/magic-show-setup.cjs --url ws://HOST:PORT --password-file F --animation <path on the OBS machine>
//        [--cam1 paced|<file|url>|ndi:NAME (HOST)|source:Existing source name] [--cam2 ...] [--cam3 ...] [--board DEVICE_ID] [--backup-mic DEVICE_ID]
// Show station: --cam1 paced --cam2 udp://127.0.0.1:29802 --cam3 udp://127.0.0.1:29803
const fs = require('node:fs')
const { createHash } = require('node:crypto')

const args = {}
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
if (!args.url || !args.animation) {
  console.error('Usage: --url ws://HOST:PORT --password-file F --animation PATH [--cam1 X] [--cam2 X] [--cam3 X]')
  process.exit(2)
}
const password = args['password-file'] ? fs.readFileSync(args['password-file'], 'utf8').trim() : ''
const hash = (value) => createHash('sha256').update(value).digest('base64')

function connect() {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(args.url)
    const pending = new Map()
    let next = 0
    socket.onerror = () => reject(new Error(`Cannot reach OBS at ${args.url}`))
    socket.onmessage = ({ data }) => {
      const { op, d } = JSON.parse(data)
      if (op === 0) {
        const a = d.authentication
        socket.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0,
          authentication: a ? hash(hash(password + a.salt) + a.challenge) : undefined } }))
      }
      if (op === 2) {
        resolve({
          close: () => socket.close(),
          request: (requestType, requestData) => new Promise((done, fail) => {
            const requestId = String(++next)
            pending.set(requestId, { done, fail, requestType })
            socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }))
          }),
        })
      }
      if (op === 7) {
        const waiting = pending.get(d.requestId)
        pending.delete(d.requestId)
        if (d.requestStatus.result) waiting.done(d.responseData)
        else waiting.fail(new Error(`${waiting.requestType}: ${d.requestStatus.code} ${d.requestStatus.comment ?? ''}`))
      }
    }
  })
}

const kindOf = (value) => value.startsWith('ndi:') ? 'ndi_source' : 'ffmpeg_source'

function sourceSettings(value) {
  if (value.startsWith('ndi:')) return { ndi_source_name: value.slice(4), ndi_bw_mode: 0, ndi_behavior: 0 } // highest quality, stay connected while hidden
  const common = { close_when_inactive: false, restart_on_activate: false, hw_decode: true }
  if (/^(rtsp|udp|srt|http):/.test(value)) {
    return { ...common, is_local_file: false, input: value, buffering_mb: 0, reconnect_delay_sec: 2,
      input_format: value.startsWith('udp:') ? 'mpegts' : '' }
  }
  return { ...common, is_local_file: true, local_file: value, looping: true }
}

async function main() {
  console.log(`OBS destination: ${args.url}`)
  const obs = await connect()
  const { request } = obs
  const sceneNames = async () => (await request('GetSceneList')).scenes.map((s) => s.sceneName)
  const items = async (sceneName) => (await request('GetSceneItemList', { sceneName })).sceneItems
  const inputNames = async () => (await request('GetInputList')).inputs.map((i) => i.inputName)
  const { baseWidth, baseHeight } = await request('GetVideoSettings')
  const fill = (sceneName, sceneItemId) => request('SetSceneItemTransform', { sceneName, sceneItemId,
    sceneItemTransform: { positionX: 0, positionY: 0, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsWidth: baseWidth, boundsHeight: baseHeight } })

  const cameras = [1, 2, 3].filter((n) => args[`cam${n}`])
  // A second run (adding a camera mid-setup) must not change what the screen or the recording is showing.
  const fresh = !(await sceneNames()).includes('SCREEN')
  if (!fresh && (await items('SCREEN')).some((i) => i.inputKind === 'ndi_source' && !i.sourceName.startsWith('Show Cam'))) {
    throw new Error('SCREEN already shows the OBS main output over NDI. This script would put camera sources back behind the animation.')
  }
  // Multiview lists the newest scene first, so create 3, 2, 1 to get tiles 1, 2, 3 on the tablet.
  for (const name of ['SCREEN', ...cameras.map((n) => `REC Cam ${n}`).reverse()]) {
    if (!(await sceneNames()).includes(name)) await request('CreateScene', { sceneName: name })
  }

  for (const n of cameras) {
    const value = args[`cam${n}`]
    const existing = value.startsWith('source:') ? value.slice(7) : undefined
    const paced = value === 'paced' // BroadcastBuddy's low-delay wired camera source (OBS plugin)
    const inputName = existing ?? (paced ? 'BroadcastBuddy Paced Tail 2' : `Show Cam ${n}`)
    const sceneName = `REC Cam ${n}`
    // Camera 1 moving between the wired source and NDI changes source name: unlist the old one, or the panel would find it first.
    let onScreen = false
    for (const old of ['BroadcastBuddy Paced Tail 2', `Show Cam ${n}`]) {
      const inScene = (await items(sceneName)).filter((i) => i.sourceName === old)
      if (existing || old === inputName || !inScene.length) continue
      const shown = (await items('SCREEN')).filter((i) => i.sourceName === old)
      onScreen ||= shown.some((i) => i.sceneItemEnabled)
      for (const [scene, list] of [[sceneName, inScene], ['SCREEN', shown]]) {
        for (const item of list) await request('RemoveSceneItem', { sceneName: scene, sceneItemId: item.sceneItemId })
      }
    }
    // Moving a camera between network stream and NDI needs a new source under the same name.
    if (!existing && !paced && (await inputNames()).includes(inputName)
      && (await request('GetInputSettings', { inputName })).inputKind !== kindOf(value)) {
      onScreen ||= Boolean((await items('SCREEN')).find((i) => i.sourceName === inputName)?.sceneItemEnabled)
      // OBS keeps a deleted source alive while a scene that is not on air still lists it, so unlist it first.
      for (const scene of [sceneName, 'SCREEN']) {
        for (const item of (await items(scene)).filter((i) => i.sourceName === inputName)) {
          await request('RemoveSceneItem', { sceneName: scene, sceneItemId: item.sceneItemId })
        }
      }
      if ((await inputNames()).includes(inputName)) await request('RemoveInput', { inputName })
      for (let i = 0; i < 20 && (await inputNames()).includes(inputName); i++) await new Promise((r) => setTimeout(r, 100))
    }
    if (!(await inputNames()).includes(inputName)) {
      if (existing) throw new Error(`OBS has no source named "${existing}"`)
      await request('CreateInput', paced ? { sceneName, inputName, inputKind: 'bb_direct_frame_trial', inputSettings: {} }
        : { sceneName, inputName, inputKind: kindOf(value), inputSettings: sourceSettings(value) })
    } else if (!existing && !paced) {
      await request('SetInputSettings', { inputName, inputSettings: sourceSettings(value), overlay: true })
    }
    await request('SetInputMute', { inputName, inputMuted: true })
    for (const scene of [sceneName, 'SCREEN']) {
      let item = (await items(scene)).find((i) => i.sourceName === inputName)
      if (!item) item = await request('CreateSceneItem', { sceneName: scene, sourceName: inputName, sceneItemEnabled: fresh || onScreen || scene !== 'SCREEN' })
      await fill(scene, item.sceneItemId)
    }
  }

  // Sound sits in every camera scene, so switching the recorded camera never drops it.
  // Board feed on track 1, a safety microphone on track 2.
  const sounds = [['Board sound', args.board, 1], ['Backup mic', args['backup-mic'], 2]].filter(([, device]) => device)
  for (const [inputName, device, track] of sounds) {
    const inputSettings = { device_id: device }
    if (!(await inputNames()).includes(inputName)) {
      await request('CreateInput', { sceneName: `REC Cam ${cameras[0]}`, inputName, inputKind: 'wasapi_input_capture', inputSettings })
    } else await request('SetInputSettings', { inputName, inputSettings, overlay: true })
    for (const n of cameras) {
      if (!(await items(`REC Cam ${n}`)).some((i) => i.sourceName === inputName)) {
        await request('CreateSceneItem', { sceneName: `REC Cam ${n}`, sourceName: inputName })
      }
    }
    await request('SetInputMute', { inputName, inputMuted: false })
    await request('SetInputAudioTracks', { inputName,
      inputAudioTracks: Object.fromEntries([1, 2, 3, 4, 5, 6].map((t) => [t, t === track])) })
    await request('SetInputAudioMonitorType', { inputName, monitorType: 'OBS_MONITORING_TYPE_NONE' })
  }
  if (sounds.length) await request('SetProfileParameter', { parameterCategory: 'AdvOut', parameterName: 'RecTracks', parameterValue: '3' })

  const animation = 'Screen Animation'
  const animationSettings = { is_local_file: true, local_file: args.animation, looping: true,
    close_when_inactive: false, restart_on_activate: false, hw_decode: true }
  if (!(await inputNames()).includes(animation)) {
    await request('CreateInput', { sceneName: 'SCREEN', inputName: animation, inputKind: 'ffmpeg_source', inputSettings: animationSettings })
  } else {
    await request('SetInputSettings', { inputName: animation, inputSettings: animationSettings, overlay: true })
  }
  // The animation must never be heard: muted, on no recording track, not monitored.
  await request('SetInputMute', { inputName: animation, inputMuted: true })
  await request('SetInputAudioTracks', { inputName: animation,
    inputAudioTracks: { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false } })
  await request('SetInputAudioMonitorType', { inputName: animation, monitorType: 'OBS_MONITORING_TYPE_NONE' })

  const screen = await items('SCREEN')
  const top = screen.find((i) => i.sourceName === animation) ??
    await request('CreateSceneItem', { sceneName: 'SCREEN', sourceName: animation })
  await fill('SCREEN', top.sceneItemId)
  await request('SetSceneItemIndex', { sceneName: 'SCREEN', sceneItemId: top.sceneItemId,
    sceneItemIndex: (await items('SCREEN')).length - 1 })
  if (fresh) await request('SetSceneItemEnabled', { sceneName: 'SCREEN', sceneItemId: top.sceneItemId, sceneItemEnabled: true })

  // Exactly one camera behind the animation: the lowest-numbered one.
  let first = true
  for (const n of fresh ? cameras : []) {
    const source = (await items(`REC Cam ${n}`))[0].sourceName
    const item = (await items('SCREEN')).find((i) => i.sourceName === source)
    await request('SetSceneItemEnabled', { sceneName: 'SCREEN', sceneItemId: item.sceneItemId, sceneItemEnabled: first })
    first = false
  }
  if (fresh && cameras.length) await request('SetCurrentProgramScene', { sceneName: `REC Cam ${cameras[0]}` })
  // Out of the multiview: a tap on the tablet must never put the stage screen into the recording.
  await request('SetSourcePrivateSettings', { sourceName: 'SCREEN', sourceSettings: { show_in_multiview: false } })
  // A new collection starts with an empty "Scene", which would take a tablet tile.
  if ((await sceneNames()).includes('Scene') && !(await items('Scene')).length) await request('RemoveScene', { sceneName: 'Scene' })
  console.log(`Scenes: ${(await sceneNames()).join(', ')}`)
  obs.close()
}

main().catch((error) => { console.error(error.message); process.exit(1) })
