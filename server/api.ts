// 브라우저가 부르는 서버 API. Vite 개발 서버 안에서 Node로 돈다.
// 하는 일은 server/service.ts, Claude 호출 규칙은 docs/agent-sdk.md를 보라.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { claudeAuthLogin, claudeAuthStatus } from './auth.ts'
import { askArrange, convertPlan, convertProduct } from './claude.ts'
import { createService, type Service } from './service.ts'

const MAX_BODY = 25 * 1024 * 1024

async function readBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new Error('파일이 너무 큽니다(최대 약 18MB)')
    chunks.push(chunk as Buffer)
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
}

async function route(service: Service, method: string, path: string, req: IncomingMessage): Promise<unknown> {
  const body = method === 'GET' ? {} : await readBody(req)
  const [head, id] = path.split('/').filter(Boolean)
  const key = `${method} ${head}${id ? '/:id' : ''}`

  switch (key) {
    case 'GET health':
      return { ok: true }
    case 'GET auth':
      return service.authStatus()
    case 'POST login':
      service.startLogin()
      return { started: true }
    case 'GET plans':
      return service.listPlans()
    case 'POST plans':
      return service.uploadPlan(body)
    case 'GET plans/:id':
      return service.getPlan(id)
    case 'POST select/:id':
      return service.selectPlan(id)
    case 'PUT plans/:id':
      await service.savePlan(id, body.plan, body.layout)
      return { ok: true }
    case 'PUT layouts/:id':
      await service.saveLayout(id, body)
      return { ok: true }
    case 'GET samples/:id':
      return service.getSample(id)
    case 'GET catalog':
      return service.catalog()
    case 'POST product-draft':
      return service.readProduct(body)
    case 'GET saves/:id':
      return service.listSaves(id)
    case 'POST saves/:id':
      return service.addSave(id, body)
    case 'POST chat':
      return service.chat(body)
    case 'POST products':
      return service.addProduct(body)
    default:
      return undefined
  }
}

export function apiPlugin(): Plugin {
  return {
    name: 'api',
    // 저장 파일이 바뀌어도 화면을 새로고침하지 않는다
    config: () => ({ server: { watch: { ignored: ['**/storage/**'] } } }),
    configureServer(server) {
      const root = server.config.root
      const service = createService({
        root,
        storageDir: join(root, 'storage'),
        authStatus: claudeAuthStatus,
        startLogin: claudeAuthLogin,
        convertPlan: convertPlan(root),
        convertProduct: convertProduct(),
        arrange: askArrange(),
      })
      server.middlewares.use('/api', async (req: IncomingMessage, res: ServerResponse) => {
        const send = (status: number, value: unknown) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(value))
        }
        const method = req.method ?? 'GET'
        // 다른 웹사이트가 몰래 보내는 요청을 막는다: 변경 요청은 JSON 형식만 받는다
        if (method !== 'GET' && !req.headers['content-type']?.startsWith('application/json')) {
          return send(415, { error: 'JSON 요청만 받습니다' })
        }
        try {
          const result = await route(service, method, new URL(req.url ?? '/', 'http://localhost').pathname, req)
          if (result === undefined) return send(404, { error: '없는 주소입니다' })
          send(200, result)
        } catch (error) {
          console.error('[api]', (error as Error).message)
          send(400, { error: (error as Error).message })
        }
      })
    },
  }
}
