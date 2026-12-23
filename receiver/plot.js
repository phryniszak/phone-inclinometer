// Live plot for a browser on this PC: the page, a stream of
// samples and status, and the settings made there.
import http from 'node:http'
import {readFileSync} from 'node:fs'

export function servePlot(port, {log, status, change}) {
  const page = readFileSync(new URL('view.html', import.meta.url))
  const viewers = new Set()
  let batch = []

  const server = http.createServer((request, response) => {
    if (request.url === '/events') {
      response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store'})
      response.write('\n')
      viewers.add(response)
      request.on('close', () => viewers.delete(response))
    } else if (request.url === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'})
      response.end(page)
    } else if (request.url === '/settings' && request.method === 'POST') {
      // Other web sites can't send this content type here without being asked first.
      if (request.headers['content-type'] !== 'application/json') return response.writeHead(415).end()
      let body = ''
      request.on('data', d => { body += d; if (body.length > 10000) request.destroy() })
      request.on('end', () => {
        try {
          const {id, ...changes} = JSON.parse(body)
          change(id, changes)
          sendStatus()
          response.writeHead(204).end()
        } catch (e) { response.writeHead(400, {'content-type': 'text/plain; charset=utf-8'}).end(e.message) }
      })
    } else response.writeHead(404).end()
  })
  server.on('error', e => log(e.code === 'EADDRINUSE'
    ? `no live plot: port ${port} is in use, perhaps by another receiver`
    : `no live plot: ${e.message}`))
  server.listen(port, '127.0.0.1', () => log(`live plot: http://localhost:${port}`))

  function sendSamples() {
    if (batch.length) for (const v of viewers) v.write(`data: ${JSON.stringify(batch)}\n\n`)
    batch = []
  }
  function sendStatus() {
    sendSamples()   // samples from before a change of settings go out before it
    for (const v of viewers) v.write(`event: status\ndata: ${JSON.stringify(status())}\n\n`)
  }
  setInterval(sendSamples, 50).unref()
  setInterval(sendStatus, 1000).unref()

  return (id, {time, angle, gap}) => { if (viewers.size) batch.push([id, time, angle, gap ? 1 : 0]) }
}
