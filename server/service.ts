// 서버가 하는 일(도면·배치·상품 저장, Claude 변환). HTTP와 분리해 테스트한다.
// 사용자가 만든 파일은 모두 storage/ 에 쓰고, data/ 와 samples/ 의 원본은 읽기만 한다.
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { arrangeByChat } from '../shared/chat.ts'
import { validatePlan } from '../shared/plan.ts'
import { createProductItem, toDraft } from '../shared/product.ts'
import type { CatalogItem, Finishes, Layout, Plan, Save } from '../shared/types.ts'
import type { AuthStatus } from './auth.ts'
import type { ImageInput } from './claude.ts'

export interface ServiceDeps {
  root: string
  storageDir: string
  authStatus: () => Promise<AuthStatus>
  startLogin: () => void
  convertPlan: (image: ImageInput) => Promise<unknown>
  convertProduct: (image: ImageInput) => Promise<unknown>
  arrange?: (prompt: string) => Promise<unknown>
}

export class UserError extends Error {}

const ID = /^[a-z0-9-]+$/
const SAMPLE = /^sample-0[1-3]$/
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const ROTATIONS = [0, 90, 180, 270]

export function createService(deps: ServiceDeps) {
  const { root, storageDir } = deps

  const readJson = async <T>(path: string): Promise<T | undefined> => {
    try {
      return JSON.parse(await readFile(path, 'utf8')) as T
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw e
    }
  }
  // 같은 파일에 쓰기가 겹쳐도 깨지지 않게 한 줄로 세우고, 임시 파일을 만든 뒤 바꿔치기한다
  let writeQueue: Promise<unknown> = Promise.resolve()
  const writeJson = (path: string, value: unknown) => {
    const job = writeQueue.then(async () => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(`${path}.tmp`, JSON.stringify(value, null, 2))
      await rename(`${path}.tmp`, path)
    })
    writeQueue = job.catch(() => {})
    return job
  }

  const planDir = (id: string) => {
    if (!ID.test(id)) throw new UserError('잘못된 도면 id입니다')
    return join(storageDir, 'plans', id)
  }
  const originalExample = () => readJson<Plan>(join(root, 'data/plans/example/plan.json')) as Promise<Plan>

  const loadPlan = async (id: string): Promise<Plan> => {
    const saved = await readJson<Plan>(join(planDir(id), 'plan.json'))
    if (saved) return saved
    if (id === 'example') return originalExample()
    throw new UserError('없는 도면입니다')
  }

  const checkFinishes = (input: unknown): Finishes => {
    if (input === undefined) return {}
    const color = (v: unknown) => v === undefined || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))
    const ok = typeof input === 'object' && input !== null && Object.values(input).every((f: any) => f && color(f.floor) && color(f.wall))
    if (!ok) throw new UserError('벽지·바닥 색 형식이 잘못됐습니다')
    return input as Finishes
  }
  const savesPath = (id: string) => join(planDir(id), 'saves.json')

  const checkLayout = (id: string, input: unknown): Layout => {
    const items = (input as Layout | undefined)?.items
    const ok =
      Array.isArray(items) &&
      items.every(
        (i) => typeof i?.id === 'string' && typeof i.catalogId === 'string' && Number.isFinite(i.x) && Number.isFinite(i.y) && ROTATIONS.includes(i.rotation),
      )
    if (!ok) throw new UserError('배치 형식이 잘못됐습니다')
    const finishes = checkFinishes((input as Layout).finishes)
    return {
      plan: id,
      items: items.map(({ id, catalogId, x, y, rotation }) => ({ id, catalogId, x, y, rotation })),
      ...(Object.keys(finishes).length ? { finishes } : {}),
    }
  }

  const setLast = (id: string) => writeJson(join(storageDir, 'state.json'), { lastPlanId: id })

  const getPlan = async (id: string) => {
    const plan = await loadPlan(id)
    const layout = (await readJson<Layout>(join(planDir(id), 'layout.json'))) ?? { plan: id, items: [] }
    return { id, plan, layout }
  }

  const requireImage = async (image: ImageInput) => {
    if (!image || !IMAGE_TYPES.includes(image.mediaType) || typeof image.data !== 'string' || !image.data) {
      throw new UserError('PNG, JPG, WEBP, GIF 이미지 파일만 올릴 수 있습니다')
    }
    if (!(await deps.authStatus()).loggedIn) throw new UserError('로그인이 필요합니다. Claude 계정을 먼저 연결해 주세요')
  }

  const products = async () => (await readJson<CatalogItem[]>(join(storageDir, 'products.json'))) ?? []

  return {
    authStatus: deps.authStatus,
    startLogin: deps.startLogin,
    getPlan,

    async listPlans() {
      let ids: string[] = []
      try {
        ids = (await readdir(join(storageDir, 'plans'))).filter((d) => ID.test(d) && d !== 'example').sort()
      } catch {
        // 아직 올린 도면이 없다
      }
      const plans = []
      for (const id of ['example', ...ids]) plans.push({ id, name: (await loadPlan(id)).name })
      const state = await readJson<{ lastPlanId: string }>(join(storageDir, 'state.json'))
      const lastPlanId = plans.some((p) => p.id === state?.lastPlanId) ? state!.lastPlanId : 'example'
      return { plans, lastPlanId }
    },

    async selectPlan(id: string) {
      const result = await getPlan(id)
      await setLast(id)
      return result
    },

    /** 이미지 → Claude → 검사 → 새 도면 저장. 검사에 실패하면 아무것도 바꾸지 않는다 */
    async uploadPlan(image: ImageInput) {
      await requireImage(image)
      const plan = validatePlan(await deps.convertPlan(image))
      const id = `plan-${Date.now().toString(36)}`
      await writeJson(join(planDir(id), 'plan.json'), plan)
      await setLast(id)
      return getPlan(id)
    },

    /** 축척 보정 저장: 도면과 배치를 함께 바꾼다 */
    async savePlan(id: string, plan: unknown, layout: unknown) {
      await loadPlan(id)
      const checked = validatePlan(plan)
      const checkedLayout = checkLayout(id, layout)
      await writeJson(join(planDir(id), 'plan.json'), checked)
      await writeJson(join(planDir(id), 'layout.json'), checkedLayout)
    },

    async listSaves(id: string): Promise<Save[]> {
      await loadPlan(id)
      return (await readJson<Save[]>(savesPath(id))) ?? []
    },

    async addSave(id: string, body: { name?: unknown; items?: unknown; finishes?: unknown }) {
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name || name.length > 40) throw new UserError('저장 이름을 1~40자로 적어 주세요')
      const { items, finishes = {} } = checkLayout(id, body)
      const list = await this.listSaves(id)
      const save: Save = { id: `save-${Date.now().toString(36)}-${list.length}`, name, savedAt: new Date().toISOString(), items, finishes }
      await writeJson(savesPath(id), [...list, save])
      return save
    },

    async saveLayout(id: string, layout: unknown) {
      await loadPlan(id)
      await writeJson(join(planDir(id), 'layout.json'), checkLayout(id, layout))
    },

    /** 예시 배치는 원본 예시 도면 위에 보여 준다 */
    async getSample(name: string) {
      if (!SAMPLE.test(name)) throw new UserError('없는 예시입니다')
      const layout = (await readJson<Layout>(join(root, 'samples', `${name}.json`)))!
      return { plan: await originalExample(), layout }
    },

    async catalog(): Promise<CatalogItem[]> {
      const base = (await readJson<CatalogItem[]>(join(root, 'data/catalog.json')))!
      return [...base, ...(await products())]
    },

    async readProduct(image: ImageInput) {
      await requireImage(image)
      return toDraft(await deps.convertProduct(image))
    },

    /** 말로 가구 배치. 저장은 화면이 한다(데이터 원본을 거친다) */
    async chat(body: { plan?: unknown; items?: unknown; message?: unknown }) {
      const message = typeof body.message === 'string' ? body.message.trim() : ''
      if (!message || message.length > 500) throw new UserError('요청을 1~500자로 적어 주세요')
      const plan = validatePlan(body.plan)
      const { items } = checkLayout('chat', { items: body.items })
      if (!(await deps.authStatus()).loggedIn) throw new UserError('로그인이 필요합니다. Claude 계정을 먼저 연결해 주세요')
      return arrangeByChat({ plan, items, catalog: await this.catalog(), message }, deps.arrange!)
    },

    async addProduct(draft: unknown) {
      const list = await products()
      let item: CatalogItem
      try {
        item = createProductItem(draft, `product-${Date.now().toString(36)}-${list.length}`)
      } catch (e) {
        throw new UserError((e as Error).message)
      }
      await writeJson(join(storageDir, 'products.json'), [...list, item])
      return item
    },
  }
}

export type Service = ReturnType<typeof createService>
