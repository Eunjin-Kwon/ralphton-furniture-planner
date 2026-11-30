// 서버 API 호출 모음. 실패하면 서버가 보낸 한국어 이유를 담아 던진다.
import type { ChatResult } from '../shared/chat.ts'
import type { ProductDraft } from '../shared/product.ts'
import type { CatalogItem, Finishes, Layout, Plan, Save } from '../shared/types.ts'

export interface PlanBundle {
  id: string
  plan: Plan
  layout: Layout
}

export interface ImageUpload {
  mediaType: string
  data: string
}

async function call<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/${path}`, {
      method,
      keepalive,
      headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    })
  } catch {
    throw new Error('서버에 연결하지 못했습니다')
  }
  const data = await res.json().catch(() => ({ error: `서버 응답 이상 (${res.status})` }))
  if (!res.ok) throw new Error(data.error ?? `서버 오류 (${res.status})`)
  return data as T
}

export const api = {
  auth: () => call<{ loggedIn: boolean }>('GET', 'auth'),
  login: () => call('POST', 'login'),
  plans: () => call<{ plans: { id: string; name: string }[]; lastPlanId: string }>('GET', 'plans'),
  selectPlan: (id: string) => call<PlanBundle>('POST', `select/${id}`),
  uploadPlan: (image: ImageUpload) => call<PlanBundle>('POST', 'plans', image),
  savePlan: (id: string, plan: Plan, layout: Layout) => call('PUT', `plans/${id}`, { plan, layout }),
  // keepalive: 새로고침 직전에 보낸 저장도 끝까지 전달된다
  saveLayout: async (id: string, layout: Layout) => void (await call('PUT', `layouts/${id}`, layout, true)),
  sample: (name: string) => call<{ plan: Plan; layout: Layout }>('GET', `samples/${name}`),
  catalog: () => call<CatalogItem[]>('GET', 'catalog'),
  readProduct: (image: ImageUpload) => call<ProductDraft>('POST', 'product-draft', image),
  saves: (id: string) => call<Save[]>('GET', `saves/${id}`),
  addSave: (id: string, body: { name: string; items: Layout['items']; finishes: Finishes }) => call<Save>('POST', `saves/${id}`, body),
  chat: (body: { plan: Plan; items: Layout['items']; message: string }) => call<ChatResult>('POST', 'chat', body),
  addProduct: (draft: ProductDraft) => call<CatalogItem>('POST', 'products', draft),
}

export function readImage(file: File): Promise<ImageUpload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ mediaType: file.type, data: String(reader.result).split(',')[1] ?? '' })
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다'))
    reader.readAsDataURL(file)
  })
}
