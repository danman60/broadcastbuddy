import { spawn } from 'child_process'
import { BROWSE_FPS } from '../../shared/stationCapture'

export interface FrameIndex {
  secondsPerTick: number
  ticks: number[]
}

export type PreviewRelay = 'udp' | 'paced' | 'both'

export const PACED_SOURCE_KIND = 'bb_direct_frame_trial'
const VIDEO_RELAY = 'tcp://127.0.0.1:29761?tcp_nodelay=1'
const AUDIO_RELAY = 'tcp://127.0.0.1:29762?tcp_nodelay=1'

export function captureArguments(
  rtspUrl: string,
  udpPort: number,
  archive: { pieces: string; list: string } | undefined,
  decode: 'cuda' | 'software',
  preview: PreviewRelay = 'udp',
  cameraAudio = true,
): string[] {
  const cuda = decode === 'cuda'
  const args = [
    '-hide_banner', '-nostats', '-loglevel', 'warning', '-progress', 'pipe:1',
    '-rtsp_transport', 'tcp', '-timeout', '5000000',
  ]
  if (cuda) args.push('-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda')
  if (preview !== 'udp') args.push('-flags', 'low_delay')
  args.push('-i', rtspUrl)
  if (archive) args.push(
    '-map', '0:v:0', '-c:v', 'copy', '-f', 'segment', '-segment_time', '10',
    '-reset_timestamps', '1', '-segment_list_type', 'csv', '-segment_list', archive.list, archive.pieces,
  )
  if (preview !== 'udp') {
    const pacedScale = cuda
      ? 'scale_cuda=1920:1080:format=nv12,hwdownload,format=nv12'
      : 'scale=1920:1080,format=nv12'
    args.push('-map', '0:v:0', '-vf', `fps=60,${pacedScale}`,
      '-c:v', 'rawvideo', '-threads:v', '1', '-an', '-flush_packets', '1', '-f', 'rawvideo', VIDEO_RELAY)
    if (cameraAudio) args.push('-map', '0:a:0', '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
      '-flush_packets', '1', '-f', 's16le', AUDIO_RELAY)
  }
  if (preview === 'paced') return args
  const scale = cuda
    ? 'scale_cuda=1920:1080:format=nv12:interp_algo=bicubic'
    : 'scale=1920:1080,format=yuv420p'
  return [...args,
    '-map', '0:v:0', '-vf', `fps=30,${scale}`,
    '-c:v', 'h264_nvenc', '-preset', 'p1', '-tune', 'ull', '-g', '30', '-b:v', '8M',
    '-map', '0:a:0?', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
    '-f', 'mpegts', `udp://127.0.0.1:${udpPort}?pkt_size=1316`,
  ]
}

export function runFfmpeg(binary: string, args: string[], onLog?: (line: string) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [
      '-hide_banner', '-loglevel', onLog ? 'info' : 'error', '-nostats', '-progress', 'pipe:1', '-nostdin', '-y', ...args,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let progress = ''
    let error = ''
    let logLine = ''
    let frames = 0
    child.stderr.on('data', (chunk: Buffer) => {
      error = (error + chunk.toString()).slice(-1200)
      if (onLog) {
        const lines = (logLine + chunk.toString()).split('\n')
        logLine = lines.pop() ?? ''
        for (const line of lines) onLog(line)
      }
    })
    child.stdout.on('data', (chunk: Buffer) => {
      const lines = (progress + chunk.toString()).split('\n')
      progress = lines.pop() ?? ''
      for (const line of lines) {
        if (line.startsWith('frame=')) frames = Number(line.slice(6))
      }
    })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve(frames)
      else reject(new Error(error.trim() || `FFmpeg exited with code ${code}`))
    })
  })
}

export async function encodeBrowse(
  binary: string, source: string, target: string, useCuda = false,
): Promise<{ frames: number; index?: FrameIndex }> {
  let secondsPerTick = 0
  const ticks: number[] = []
  let indexValid = true
  // Limit the background decoder so the 4K camera can keep its live feed.
  const input = useCuda ? ['-readrate', '0.9', '-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda'] : []
  const scale = useCuda
    ? 'scale_cuda=1920:1080:format=nv12:interp_algo=bicubic,hwdownload,format=nv12,format=yuv420p'
    : 'scale=1920:1080'
  // Normalize timestamps to one 60 fps slot per decoded frame. There is no frame
  // duplication or dropping, so the displayed browse index is the 4K decode index.
  const frames = await runFfmpeg(binary, [
    '-copyts', ...input, '-i', source, '-map', '0:v:0', '-an',
    '-vf', `showinfo=checksum=0,${scale},setsar=1,settb=1/${BROWSE_FPS},setpts=N`,
    '-enc_time_base', `1:${BROWSE_FPS}`, '-vsync', '0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-crf', '20',
    '-pix_fmt', 'yuv420p', '-g', '60', '-movflags', '+faststart', target,
  ], (line) => {
    if (!line.includes('Parsed_showinfo_')) return
    const base = line.match(/config in time_base: (\d+)\/(\d+)/)
    if (base) secondsPerTick = Number(base[1]) / Number(base[2])
    const frame = line.match(/\bn:\s*(\d+)\s+pts:\s*(-?\d+)/)
    if (frame) {
      const tick = Number(frame[2])
      if (Number(frame[1]) !== ticks.length || !Number.isSafeInteger(tick) || tick <= (ticks.at(-1) ?? -Infinity)) {
        indexValid = false
      }
      ticks.push(tick)
    }
  })
  return { frames, index: indexValid && ticks.length === frames && secondsPerTick > 0 ? { secondsPerTick, ticks } : undefined }
}

export async function extractFrame(binary: string, source: string, frame: number, target: string, index?: FrameIndex): Promise<number> {
  const tick = index?.ticks?.[frame]
  if (index && typeof tick === 'number' && Number.isSafeInteger(tick) && Number.isFinite(index.secondsPerTick) && index.secondsPerTick > 0) {
    const seconds = tick * index.secondsPerTick
    if (seconds > 2) {
      try {
        const frames = await runFfmpeg(binary, [
          '-copyts', '-seek_timestamp', '1', '-ss', (seconds - 0.5).toFixed(6), '-i', source,
          '-map', '0:v:0', '-vf', `select=eq(pts\\,${tick})`, '-frames:v', '1', '-q:v', '2', '-update', '1', target,
        ])
        if (frames === 1) return frames
      } catch { /* Fall back to the original decode index if this input cannot seek. */ }
    }
  }
  return runFfmpeg(binary, [
    '-i', source, '-map', '0:v:0', '-vf', `select=eq(n\\,${frame})`,
    '-frames:v', '1', '-q:v', '2', '-update', '1', target,
  ])
}
