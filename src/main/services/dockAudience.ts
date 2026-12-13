import { app, shell } from 'electron'
import { createHmac } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DockEventAudience } from '../../shared/obsPlugin'
import * as settings from './settings'
import { requestObsDockNative } from './obsDockNative'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function dockAudienceEvent(next?: unknown): string {
  if (next !== undefined) {
    if (typeof next !== 'string' || !uuid.test(next.trim())) throw new Error('Enter the CommandCentered event ID.')
    settings.set('dockAudienceEventId', next.trim().toLowerCase())
  }
  return settings.get('dockAudienceEventId') || settings.get('ccRelayConfig')?.eventId || ''
}

function destinationProof(settings: unknown, secret: string): string | undefined {
  if (!settings || typeof settings !== 'object') return undefined
  const { server, key } = settings as { server?: unknown; key?: unknown }
  if (typeof server !== 'string' || typeof key !== 'string' || !key) return undefined
  try {
    const parts = /^rtmps?:\/\/([^/?#\s]+)(\/[^?#\s]*)?$/i.exec(server)
    const url = new URL(server)
    if (!parts || /[@%\\]/.test(parts[1]) || !url.hostname || url.username || url.password) return undefined
    const port = url.port || (url.protocol === 'rtmps:' ? '443' : '1935')
    const target = `${url.protocol}//${url.hostname.toLowerCase()}:${port}${(parts[2] ?? '').replace(/\/$/, '')}`
    return createHmac('sha256', secret).update(JSON.stringify([target, key])).digest('hex')
  } catch {
    return undefined
  }
}

async function readObsDestination(pipe: string | undefined, secret: string) {
  if (!pipe) return null
  const status = await requestObsDockNative(pipe, { action: 'stream-destination' }).catch(() => null) as {
    ok?: boolean; streaming?: boolean; reconnecting?: boolean; revision?: number
  } | null
  if (!status?.ok || typeof status.streaming !== 'boolean' || !Number.isSafeInteger(status.revision)) return null
  return { proof: destinationProof(status, secret), revision: status.revision,
    streaming: status.streaming, reconnecting: status.reconnecting === true }
}

export async function readDockAudience(eventId: unknown, streamId?: unknown, controlPipe?: string): Promise<DockEventAudience> {
  if (typeof eventId !== 'string' || !uuid.test(eventId)) throw new Error('Choose a CommandCentered event to monitor.')
  if (streamId !== undefined && (typeof streamId !== 'string' || !uuid.test(streamId))) {
    throw new Error('Choose a valid event stream.')
  }
  const testUrl = process.env.BB_EVENT_QA_BASE_URL || ''
  const useTestServer = !app.isPackaged && /^http:\/\/127\.0\.0\.1:\d+$/.test(testUrl)
  const baseUrl = useTestServer ? testUrl : 'https://commandcentered.vercel.app'
  const apiKey = useTestServer ? process.env.BB_EVENT_QA_API_KEY :
    await readFile(join(app.getPath('userData'), 'obs-event-monitor.key'), 'utf8').then((key) => key.trim()).catch(() => '')
  if (!apiKey) throw new Error('The BroadcastBuddy event monitor needs its CommandCentered connection.')
  const local = await readObsDestination(controlPipe, apiKey)
  const headers: Record<string, string> = { 'X-API-Key': apiKey, 'X-Tenant-Id': '00000000-0000-0000-0000-000000000001' }
  if (local?.proof) headers['X-Broadcast-Destination-Proof'] = local.proof
  const url = new URL('/api/v1/broadcast-package/' + eventId + '/audience', baseUrl)
  const requestedStream = typeof streamId === 'string' ? streamId.toLowerCase() : undefined
  if (requestedStream) url.searchParams.set('streamId', requestedStream)
  const response = await fetch(url, {
    headers,
    redirect: 'error', signal: AbortSignal.timeout(5_000),
  }).catch(() => { throw new Error('Could not reach CommandCentered.') })
  if (response.status === 401) throw new Error('Check the CommandCentered connection in BroadcastBuddy.')
  if (response.status === 403) throw new Error('This CommandCentered connection cannot monitor the selected event.')
  if (response.status === 404) throw new Error('CommandCentered has no monitor for this event or show.')
  if (!response.ok) throw new Error('The event monitor is temporarily unavailable.')
  const result = await response.json().catch(() => null) as DockEventAudience | null
  if (!result || result.eventId !== eventId.toLowerCase() || !result.selected ||
      (requestedStream !== undefined && result.selected.id !== requestedStream) ||
      typeof result.selected.status !== 'string' || typeof result.selected.chatEnabled !== 'boolean' ||
      !Array.isArray(result.streams) || !result.streams.every((stream) =>
        typeof stream?.id === 'string' && uuid.test(stream.id) && typeof stream.title === 'string') ||
      !result.streams.some(({ id }) => id === result.selected.id) || !Array.isArray(result.messages) ||
      !result.messages.every((message) => typeof message?.id === 'string' && typeof message.author === 'string' &&
        typeof message.text === 'string' && Number.isFinite(Date.parse(message.createdAt))) ||
      !result.cloudflare || (result.cloudflare.live !== null && typeof result.cloudflare.live !== 'boolean') ||
      (result.cloudflare.viewers !== null && (!Number.isSafeInteger(result.cloudflare.viewers) || result.cloudflare.viewers < 0)) ||
      (result.destination != null && result.destination !== 'match' && result.destination !== 'mismatch') ||
      !Number.isFinite(Date.parse(result.checkedAt))) {
    throw new Error('CommandCentered returned an invalid event monitor response.')
  }
  const latest = local?.proof ? await readObsDestination(controlPipe, apiKey) : local
  const unchanged = latest?.proof && local && latest.revision === local.revision && latest.proof === local.proof &&
    latest.streaming === local.streaming && latest.reconnecting === local.reconnecting
  return { eventId: result.eventId, streams: result.streams, selected: result.selected, cloudflare: result.cloudflare,
    checkedAt: result.checkedAt, messages: result.messages, destination: unchanged ? result.destination ?? null : null,
    obs: latest ? { streaming: latest.streaming, reconnecting: latest.reconnecting } : null }
}

export async function openDockAudienceWatch(eventId: unknown, streamId: unknown): Promise<void> {
  if (typeof streamId !== 'string' || !uuid.test(streamId)) throw new Error('Choose a valid event stream.')
  const result = await readDockAudience(eventId, streamId)
  const slug = result.selected.watchSlug
  if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/i.test(slug)) {
    throw new Error('This show has no buyer watch page.')
  }
  await shell.openExternal(`https://watch.streamstage.live/watch/${slug}`)
}
