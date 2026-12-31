#!/usr/bin/env node
// Reads (and with --apply sets) one Tail 2's card and network-stream settings.
//   node scripts/tune-camera.cjs --url http://CAMERA_HOST[:PORT] [--ndi] [--apply]
// Target: card 4K30, stream h264 1080p30 at 15 Mbps over RTSP, or over NDI with --ndi (one or the other, never both). Above 4K30 the camera forces stream = card.
const url = process.argv[process.argv.indexOf('--url') + 1]
const apply = process.argv.includes('--apply')
if (!process.argv.includes('--url') || !/^https?:\/\//.test(url ?? '')) {
  console.error('Usage: --url http://CAMERA_HOST[:PORT] [--ndi] [--apply]')
  process.exit(2)
}

const protocol = process.argv.includes('--ndi') ? 'ndi' : 'rtsp'
// Card resolution first: the stream can only differ once the card is at 4K30 or below.
const wanted = [
  ['record/resolution', 'resolution', '3840X2160P30'],
  ['ndi-rtsp-srt/encoder', 'encoder', 'h264'],
  ['ndi-rtsp-srt/resolution', 'resolution', '1920X1080P30'],
  ['ndi-rtsp-srt/bitrate', 'bitrate', 15],
  ['ndi-rtsp-srt/control', 'control', protocol],
]

async function call(path, body) {
  const response = await fetch(`${url}/camera/sdk/${path}`, {
    method: body ? 'PUT' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return body ? undefined : response.json()
}

// The camera reports a new value a few seconds after accepting it.
async function put(path, key, value) {
  let current = (await call(path))[key]
  if (current === value) return current
  await call(path, { [key]: value })
  for (let i = 0; i < 20 && current !== value; i++) {
    await new Promise((done) => setTimeout(done, 500))
    current = (await call(path))[key]
  }
  return current
}

async function main() {
  console.log(`Camera: ${url}${apply ? '' : ' (read only)'}`)
  // A real Tail 2 answers 500 to stream changes while it is streaming, so stop it first when any are needed.
  const now = {}
  for (const [path, key] of wanted) now[path] = (await call(path))[key]
  const pending = wanted.filter(([path, , value]) => now[path] !== value)
  if (apply && now['ndi-rtsp-srt/control'] !== 'off' && pending.some(([path]) => path !== 'ndi-rtsp-srt/control')) {
    await put('ndi-rtsp-srt/control', 'control', 'off')
  }
  let wrong = 0
  for (const [path, key, value] of wanted) {
    const before = now[path]
    const after = apply && pending.length ? await put(path, key, value) : before
    if (after !== value) wrong++
    console.log(`${path}: ${before}${after === before ? '' : ` -> ${after}`}${after === value ? '' : `  (wanted ${value})`}`)
  }
  // With --apply a setting that did not take is a failure.
  if (apply && wrong) process.exit(1)
}

main().catch((error) => { console.error(error.message); process.exit(1) })
