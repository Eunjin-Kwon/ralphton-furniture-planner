import { describe, expect, test } from 'vitest'
import { createStore } from '../src/store.ts'
import type { Layout, LayoutItem } from '../shared/types.ts'
import { catalog, examplePlan } from './helpers.ts'

const desk = (id: string, x = 200): LayoutItem => ({ id, catalogId: 'desk', x, y: 200, rotation: 0 })

function setup() {
  const saved: Record<string, Layout> = {}
  const store = createStore({ saveLayout: async (id, layout) => void (saved[id] = structuredClone(layout)) })
  store.set({ catalog: catalog() })
  // 앱처럼 저장을 마친 뒤에 서버에서 읽어 온다
  const load = async (id: string) => {
    await store.flush()
    store.loadPlan({ id, plan: examplePlan(), layout: saved[id] ?? { plan: id, items: [] } })
  }
  return { store, saved, load }
}

describe('데이터 원본(store)', () => {
  test('변경은 구독자에게 알리고 자동 저장된다', async () => {
    const { store, saved, load } = setup()
    await load('example')
    let seen = 0
    store.subscribe((s) => (seen = s.items.length))
    store.setItems([desk('a')])
    expect(seen).toBe(1)
    await store.flush()
    expect(saved.example.items).toEqual([desk('a')])
  })

  test('저장했다 불러오면 모든 가구의 x, y, 회전이 같다', async () => {
    const { store, load } = setup()
    await load('example')
    const items: LayoutItem[] = [desk('a', 115), { id: 'b', catalogId: 'sofa-3', x: 432, y: 600, rotation: 270 }]
    store.setItems(items)
    await store.flush()
    await load('plan-b')
    await load('example')
    expect(store.get().items).toEqual(items)
  })

  test('도면 A와 B에 각각 가구를 놓고 오가면 각자의 배치가 유지된다', async () => {
    const { store, load } = setup()
    await load('plan-a')
    store.setItems([desk('a')])
    await load('plan-b') // 저장 대기 중에 바꿔도 잃지 않는다
    store.setItems([desk('b', 300), desk('c', 400)])
    await load('plan-a')
    await store.flush()
    expect(store.get().items.map((i) => i.id)).toEqual(['a'])
    await load('plan-b')
    expect(store.get().items.map((i) => i.id)).toEqual(['b', 'c'])
  })

  test('예시를 열고 가구를 옮긴 뒤 돌아오면 저장된 내 배치가 바뀌지 않았다', async () => {
    const { store, saved, load } = setup()
    await load('plan-a')
    store.setItems([desk('mine')])
    store.openSample('sample-01', { plan: examplePlan(), layout: { plan: 'example', items: [desk('s1')] } })
    expect(store.get().preview).toBe('sample-01')
    store.updateItem('s1', { x: 500 })
    await store.flush()
    expect(Object.keys(saved)).toEqual(['plan-a'])
    store.openSample('sample-02', { plan: examplePlan(), layout: { plan: 'example', items: [] } })
    store.closeSample()
    await store.flush()
    expect(store.get()).toMatchObject({ planId: 'plan-a', preview: null, items: [desk('mine')] })
    expect(saved['plan-a'].items).toEqual([desk('mine')])
  })

  test('삭제하면 선택도 풀린다', async () => {
    const { store, load } = setup()
    await load('example')
    store.setItems([desk('a')])
    store.set({ selectedId: 'a' })
    store.removeItem('a')
    expect(store.get()).toMatchObject({ items: [], selectedId: null })
  })
})
