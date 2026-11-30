import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { createService } from '../server/service.ts'
import { buildModel, wallpaperPanels } from '../src/model3d.ts'
import { renderPlan } from '../src/render2d.ts'
import { createStore } from '../src/store.ts'
import type { Layout } from '../shared/types.ts'
import { examplePlan } from './helpers.ts'

const plan = examplePlan()
const finishes = { 'r-room1': { floor: '#8b5a2b', wall: '#a7c4a0' } }

describe('필수 7: 벽지·바닥', () => {
  test('벽지는 고른 방 안쪽 벽에만 생기고 문·창문 자리는 비어 있다', () => {
    const model = buildModel(plan, [], [])
    const panels = wallpaperPanels(plan, model.walls, finishes)
    expect(panels.length).toBeGreaterThan(3)
    // 작은방 1: x 10~374, y 10~414
    for (const { box, color } of panels) {
      expect(color).toBe('#a7c4a0')
      expect(box.x).toBeGreaterThan(8)
      expect(box.x).toBeLessThan(376)
      expect(box.z).toBeGreaterThan(8)
      expect(box.z).toBeLessThan(416)
    }
    for (const o of model.openings) {
      const y = o.bottom + o.height / 2
      const covered = panels.some(({ box }) => Math.abs(o.x - box.x) < Math.max(box.w / 2, o.thickness / 2 + 2) && Math.abs(o.z - box.z) < Math.max(box.d / 2, o.thickness / 2 + 2) && Math.abs(y - box.y) < box.h / 2)
      expect(covered, o.id).toBe(false)
    }
  })

  test('2D 바닥색에 반영된다', () => {
    expect(renderPlan(plan, {}, finishes)).toContain('style="fill:#8b5a2b"')
  })

  test('고른 색은 저장되고, 예시를 보는 중에는 저장하지 않는다', async () => {
    const saved: Layout[] = []
    const store = createStore({ saveLayout: async (_id, l) => void saved.push(l) })
    store.loadPlan({ id: 'example', plan, layout: { plan: 'example', items: [] } })
    store.setFinish(['r-room1'], { floor: '#8b5a2b' })
    store.setFinish(['r-room1'], { wall: '#a7c4a0' })
    await store.flush()
    expect(saved.at(-1)!.finishes).toEqual(finishes)
    store.openSample('sample-01', { plan, layout: { plan: 'example', items: [] } })
    store.setFinish(['r-bath'], { wall: '#000000' })
    store.closeSample()
    await store.flush()
    expect(saved).toHaveLength(1)
    expect(store.get().finishes).toEqual(finishes)
  })
})

describe('필수 7: 이름 붙여 저장', () => {
  test('저장본이 목록에 남고 값이 같다. 잘못된 색과 빈 이름은 거절한다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rfp-'))
    const service = createService({
      root: fileURLToPath(new URL('..', import.meta.url)), storageDir: dir,
      authStatus: async () => ({ loggedIn: true }), startLogin: () => {}, convertPlan: async () => plan, convertProduct: async () => ({}),
    })
    const items = [{ id: 'a', catalogId: 'desk', x: 100, y: 120, rotation: 90 as const }]
    await service.addSave('example', { name: '첫 번째', items, finishes })
    await service.addSave('example', { name: '두 번째', items: [], finishes: {} })
    const saves = await service.listSaves('example')
    expect(saves.map((s) => s.name)).toEqual(['첫 번째', '두 번째'])
    expect(saves[0]).toMatchObject({ items, finishes })
    await expect(service.addSave('example', { name: ' ', items })).rejects.toThrow()
    await expect(service.addSave('example', { name: 'x', items, finishes: { 'r-room1': { wall: 'url(x)' } } })).rejects.toThrow()
    await service.saveLayout('example', { items, finishes })
    expect((await service.getPlan('example')).layout.finishes).toEqual(finishes)
    rmSync(dir, { recursive: true, force: true })
  })
})
