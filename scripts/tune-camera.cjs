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

// Card resolution first: the stream can only differ once the card is at 4K30 or below.
const wanted = [
  ['record/resolution', 'resolution', '3840X2160P30'],
  ['ndi-rtsp-srt/control', 'control', process.argv.includes('--ndi') ? 'ndi' : 'rtsp'],
  ['ndi-rtsp-srt/encoder', 'encoder', 'h264'],
  ['ndi-rtsp-srt/resolution', 'resolution', '1920X1080P30'],
  ['ndi-rtsp-srt/bitrate', 'bitrate', 15],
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

async function main() {
  console.log(`Camera: ${url}${apply ? '' : ' (read only)'}`)
  let wrong = 0
  for (const [path, key, value] of wanted) {
    const before = (await call(path))[key]
    let after = before
    if (apply && before !== value) {
      await call(path, { [key]: value })
      after = (await call(path))[key]
    }
    if (after !== value) wrong++
    console.log(`${path}: ${before}${after === before ? '' : ` -> ${after}`}${after === value ? '' : `  (wanted ${value})`}`)
  }
  // With --apply a setting that did not take is a failure.
  if (apply && wrong) process.exit(1)
}

main().catch((error) => { console.error(error.message); process.exit(1) })
