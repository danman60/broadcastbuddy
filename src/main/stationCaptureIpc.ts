import { dialog, ipcMain, protocol, shell } from 'electron'
import { createReadStream } from 'fs'
import { lstat } from 'fs/promises'
import path from 'path'
import { Readable } from 'stream'
import { IPC } from '../shared/types'
import type { StationCaptureSettings } from '../shared/stationCapture'
import * as capture from './services/stationCapture'
import * as settings from './services/settings'

export function registerStationMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([{
    scheme: 'bb-flipbook',
    privileges: { standard: true, secure: true, stream: true },
  }])
}

export async function serveBrowseCopy(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const file = url.hostname === 'browse' ? capture.getBrowseFile(url.pathname.slice(1)) : null
  if (!file) return new Response(null, { status: 404 })
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })

  const size = await lstat(file).then((info) => info.isFile() ? info.size : 0, () => 0)
  if (!size) return new Response(null, { status: 404 })
  const headers = new Headers({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' })
  const requestedRange = request.headers.get('Range')
  const range = requestedRange?.match(/^bytes=(\d*)-(\d*)$/)
  const start = Number(range?.[1] || 0)
  const end = Math.min(Number(range?.[2] || size - 1), size - 1)
  const suffix = range && !range[1] && range[2] ? Math.max(0, size - Number(range[2])) : null
  const first = suffix ?? start
  const last = suffix === null ? end : size - 1
  if (requestedRange && (!range || (!range[1] && !range[2]) || !Number.isSafeInteger(first) ||
      !Number.isSafeInteger(last) || first > last || first >= size || range[2] === '0' && suffix !== null)) {
    headers.set('Content-Range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  headers.set('Content-Length', String(last - first + 1))
  if (range) headers.set('Content-Range', `bytes ${first}-${last}/${size}`)
  const body = request.method === 'GET'
    ? Readable.toWeb(createReadStream(file, { start: first, end: last }), {
      strategy: { highWaterMark: 256 * 1024, size: (chunk: Buffer) => chunk.byteLength },
    })
    : null
  return new Response(body as ReadableStream<Uint8Array> | null, { status: range ? 206 : 200, headers })
}

export function registerStationCaptureIpc(): void {
  protocol.handle('bb-flipbook', serveBrowseCopy)
  ipcMain.handle(IPC.STATION_STATUS, () => ({
    config: settings.get('stationCapture'),
    status: capture.getStationCaptureStatus(),
  }))
  ipcMain.handle(IPC.STATION_CONFIGURE, (_event, config: StationCaptureSettings) => capture.configureStationCapture(config))
  ipcMain.handle(IPC.STATION_CHOOSE_FOLDER, chooseCaptureFolder)
  ipcMain.handle(IPC.STATION_OPEN_FOLDER, openCaptureFolder)
  ipcMain.handle(IPC.STATION_RETRY, (_event, id: string) => capture.retryBook(id))
  ipcMain.handle(IPC.STATION_SAVE_PHOTO, (_event, id: string, frame: number) => saveCapturePhoto(id, frame))
}

export async function chooseCaptureFolder(): Promise<string | null> {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
  return result.filePaths[0] ?? null
}

export async function openCaptureFolder(): Promise<void> {
  const directory = capture.getStationCaptureStatus().directory
  if (directory) {
    const error = await shell.openPath(directory)
    if (error) throw new Error(error)
  }
}

export async function saveCapturePhoto(id: string, frame: number): Promise<boolean> {
  if (!capture.getBrowseFile(id) || !Number.isSafeInteger(frame)) throw new Error('Select a frame from a finished flip book.')
  const result = await dialog.showSaveDialog({
    defaultPath: path.join(capture.getStationCaptureStatus().directory, `frame-${frame + 1}.jpg`),
    filters: [{ name: 'JPEG image', extensions: ['jpg', 'jpeg'] }],
  })
  if (result.canceled || !result.filePath) return false
  await capture.saveFrame(id, frame, result.filePath)
  return true
}
