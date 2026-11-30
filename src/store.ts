// 데이터 원본(source of truth)은 여기 하나다.
// 2D, 3D, popover, 컨트롤 패널은 이 상태를 읽어 그리고, 모든 변경은 이 함수들을 거친다.
import type { CatalogItem, Finishes, Layout, LayoutItem, Plan } from '../shared/types.ts'

export interface State {
  plans: { id: string; name: string }[]
  planId: string
  plan: Plan | null
  items: LayoutItem[]
  finishes: Finishes
  catalog: CatalogItem[]
  loggedIn: boolean | null // null은 확인 중
  selectedId: string | null
  /** popover를 띄울 화면 좌표(가구를 클릭한 자리) */
  anchor: { x: number; y: number } | null
  selectedRoomId: string | null
  selectedWallId: string | null
  /** 예시 배치를 보는 중이면 그 이름. 이때의 변경은 저장하지 않는다 */
  preview: string | null
}

export interface Persist {
  saveLayout: (planId: string, layout: Layout) => Promise<void>
  onError?: (error: Error) => void
}

const SAVE_DELAY = 250

export function createStore(persist: Persist) {
  let state: State = {
    plans: [], planId: 'example', plan: null, items: [], finishes: {}, catalog: [], loggedIn: null,
    selectedId: null, anchor: null, selectedRoomId: null, selectedWallId: null, preview: null,
  }
  const listeners: ((s: State) => void)[] = []
  let pending: { planId: string; layout: Layout } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let queue: Promise<void> = Promise.resolve()
  let backup: Pick<State, 'planId' | 'plan' | 'items' | 'finishes'> | null = null

  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch }
    listeners.forEach((fn) => fn(state))
  }

  /** 대기 중인 저장을 바로 보낸다. 저장은 보낸 순서대로 처리한다 */
  const flush = () => {
    clearTimeout(timer)
    const job = pending
    pending = null
    if (job) {
      queue = queue.then(() => persist.saveLayout(job.planId, job.layout)).catch((e) => persist.onError?.(e as Error))
    }
    return queue
  }

  const scheduleSave = (items: LayoutItem[], finishes: Finishes) => {
    if (state.preview) return
    const layout: Layout = { plan: state.planId, items, ...(Object.keys(finishes).length ? { finishes } : {}) }
    pending = { planId: state.planId, layout }
    clearTimeout(timer)
    timer = setTimeout(flush, SAVE_DELAY)
  }

  const setItems = (items: LayoutItem[]) => {
    scheduleSave(items, state.finishes)
    const alive = items.some((i) => i.id === state.selectedId)
    set({ items, selectedId: alive ? state.selectedId : null })
  }

  const cleared = { selectedId: null, selectedRoomId: null, selectedWallId: null }

  return {
    get: () => state,
    set,
    flush,
    subscribe(fn: (s: State) => void) {
      listeners.push(fn)
    },
    setItems,
    /** 고른 방들의 바닥색·벽지색을 바꾼다 */
    setFinish(roomIds: string[], patch: { floor?: string; wall?: string }) {
      const finishes = { ...state.finishes }
      for (const id of roomIds) finishes[id] = { ...finishes[id], ...patch }
      scheduleSave(state.items, finishes)
      set({ finishes })
    },
    /** 저장본 불러오기: 배치와 벽지·바닥을 함께 바꾼다 */
    applySave({ items, finishes }: { items: LayoutItem[]; finishes: Finishes }) {
      scheduleSave(items, finishes)
      set({ items, finishes, selectedId: null, anchor: null })
    },
    /** 지금 도면을 처음 상태(가구 없음, 기본 벽지·바닥)로 비운다. 예시를 보는 중에는 하지 않는다 */
    reset() {
      if (state.preview) return
      scheduleSave([], {})
      set({ items: [], finishes: {}, selectedId: null, anchor: null })
    },
    updateItem(id: string, patch: Partial<LayoutItem>) {
      setItems(state.items.map((i) => (i.id === id ? { ...i, ...patch } : i)))
    },
    removeItem(id: string) {
      setItems(state.items.filter((i) => i.id !== id))
    },
    loadPlan({ id, plan, layout }: { id: string; plan: Plan; layout: Layout }) {
      flush()
      backup = null
      set({ ...cleared, planId: id, plan, items: layout.items, finishes: layout.finishes ?? {}, preview: null })
    },
    openSample(name: string, sample: { plan: Plan; layout: Layout }) {
      flush()
      if (!state.preview) backup = { planId: state.planId, plan: state.plan, items: state.items, finishes: state.finishes }
      set({ ...cleared, planId: 'example', plan: sample.plan, items: sample.layout.items, finishes: {}, preview: name })
    },
    closeSample() {
      if (!backup) return
      set({ ...cleared, ...backup, preview: null })
      backup = null
    },
  }
}

export type Store = ReturnType<typeof createStore>
