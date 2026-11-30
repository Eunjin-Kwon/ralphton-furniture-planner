import { describe, expect, test } from 'vitest'
import { createStore } from '../src/store.ts'
import type { Layout } from '../shared/types.ts'
import { examplePlan } from './helpers.ts'

describe('필수 10: 처음 상태로 비우기', () => {
  test('지금 도면의 가구와 벽지·바닥이 비워져 저장된다', async () => {
    const saved: Layout[] = []
    const store = createStore({ saveLayout: async (_id, l) => void saved.push(l) })
    store.loadPlan({
      id: 'plan-a', plan: examplePlan(),
      layout: { plan: 'plan-a', items: [{ id: 'a', catalogId: 'desk', x: 1, y: 1, rotation: 0 }], finishes: { 'r-room1': { wall: '#000000' } } },
    })
    store.set({ selectedId: 'a' })
    store.reset()
    await store.flush()
    expect(store.get()).toMatchObject({ items: [], finishes: {}, selectedId: null })
    expect(saved.at(-1)).toEqual({ plan: 'plan-a', items: [] })
  })

  test('예시를 보는 중에는 내 배치를 비우지 않는다', async () => {
    const saved: Layout[] = []
    const store = createStore({ saveLayout: async (_id, l) => void saved.push(l) })
    store.openSample('sample-01', { plan: examplePlan(), layout: { plan: 'example', items: [{ id: 's', catalogId: 'desk', x: 1, y: 1, rotation: 0 }] } })
    store.reset()
    await store.flush()
    expect(store.get().items).toHaveLength(1)
    expect(saved).toEqual([])
  })
})
