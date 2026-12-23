// Live plot for a browser on this PC: one page and one stream of samples.
import http from 'node:http'
import {readFileSync} from 'node:fs'

export function servePlot(port, log) {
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
    } else response.writeHead(404).end()
  })
  server.on('error', e => log(e.code === 'EADDRINUSE'
    ? `no live plot: port ${port} is in use, perhaps by another receiver`
    : `no live plot: ${e.message}`))
  server.listen(port, '127.0.0.1', () => log(`live plot: http://localhost:${port}`))

  setInterval(() => {
    if (batch.length) for (const v of viewers) v.write(`data: ${JSON.stringify(batch)}\n\n`)
    batch = []
  }, 50).unref()

  return ({time, name, angle, gap}) => { if (viewers.size) batch.push([name, time, angle, gap ? 1 : 0]) }
}
