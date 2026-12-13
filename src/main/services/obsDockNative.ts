import { createConnection } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

function exchange(pipe: string, request: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(pipe)
    let response = ''
    socket.setEncoding('utf8')
    socket.setTimeout(1_500)
    socket.once('connect', () => socket.write(request))
    socket.once('error', reject)
    socket.once('close', () => reject(new Error('OBS closed the stream control connection.')))
    socket.once('timeout', () => {
      socket.destroy()
      reject(new Error('OBS stream control timed out.'))
    })
    socket.on('data', (text: string) => {
      response += text
      if (Buffer.byteLength(response) > 4_096) {
        socket.destroy()
        reject(new Error('Invalid OBS stream control reply.'))
        return
      }
      const newline = response.indexOf('\n')
      if (newline === -1) return
      try { resolve(JSON.parse(response.slice(0, newline))) }
      catch { reject(new Error('Invalid OBS stream control reply.')) }
      finally { socket.destroy() }
    })
  })
}

let queued = Promise.resolve()

export function requestObsDockNative(pipe: string, request: object): Promise<unknown> {
  const operation = queued.then(async () => {
    const payload = JSON.stringify(request)
    for (let attempt = 0; ; attempt++) {
      try { return await exchange(pipe, payload) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EBUSY' || attempt >= 9) throw error
        await delay(50)
      }
    }
  })
  queued = operation.then(() => undefined, () => undefined)
  return operation
}
