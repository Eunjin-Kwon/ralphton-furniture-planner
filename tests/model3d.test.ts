import { describe, expect, test } from 'vitest'
import { wallLength } from '../shared/plan.ts'
import { buildModel } from '../src/model3d.ts'
import type { Layout } from '../shared/types.ts'
import { catalog, examplePlan, readJson } from './helpers.ts'

const plan = examplePlan()
const sample = readJson<Layout>('samples/sample-01.json')
const model = buildModel(plan, sample.items, catalog())

describe('필수 3: 3D 공간', () => {
  test('벽 8개이고 길이와 두께가 도면과 같고, 높이는 천장 230cm', () => {
    expect(model.walls).toHaveLength(8)
    for (const wall of plan.walls) {
      const m = model.walls.find((w) => w.id === wall.id)!
      expect(m.length).toBe(wallLength(wall))
      expect(m.thickness).toBe(wall.thickness)
      expect(Math.max(...m.boxes.map((b) => b.y + b.h / 2))).toBe(230)
    }
  })

  test('문·창문의 위치와 폭·높이가 도면과 같다', () => {
    expect(model.openings).toHaveLength(10)
    for (const o of plan.openings) {
      const m = model.openings.find((x) => x.id === o.id)!
      const w = plan.walls.find((x) => x.id === o.wall)!
      const horizontal = w.a.y === w.b.y
      const sign = horizontal ? Math.sign(w.b.x - w.a.x) : Math.sign(w.b.y - w.a.y)
      expect(m.x).toBe(horizontal ? w.a.x + sign * o.t : w.a.x)
      expect(m.z).toBe(horizontal ? w.a.y : w.a.y + sign * o.t)
      expect(m.width).toBe(o.width)
    }
    const heights = Object.fromEntries(model.openings.map((o) => [o.id, [o.bottom, o.height]]))
    expect(heights['d-entry']).toEqual([0, 210])
    expect(heights['n-living']).toEqual([0, 210]) // 거실의 큰 창은 바닥부터
    expect(heights['n-room1']).toEqual([90, 120])
    expect(heights['n-bath']).toEqual([90, 120])
  })

  test('개구부 자리에는 벽이 없다', () => {
    for (const o of model.openings) {
      const wall = model.walls.find((w) => w.id === o.wallId)!
      const y = o.bottom + o.height / 2
      const solid = wall.boxes.some((b) => Math.abs(o.x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.h / 2 && Math.abs(o.z - b.z) < b.d / 2)
      expect(solid, o.id).toBe(false)
    }
  })

  test('가구의 3D 위치·크기·회전이 2D와 같고 좌우가 뒤집히지 않는다', () => {
    expect(model.furniture).toHaveLength(sample.items.length)
    const front = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] } as const
    for (const item of sample.items) {
      const spec = catalog().find((c) => c.id === item.catalogId)!
      const f = model.furniture.find((x) => x.id === item.id)!
      expect([f.x, f.z, f.y]).toEqual([item.x, item.y, spec.height / 2]) // 2D x→3D x(좌우), 2D y→3D z(앞뒤)
      const turned = item.rotation % 180 !== 0
      expect([f.w, f.d, f.h]).toEqual([turned ? spec.depth : spec.width, turned ? spec.width : spec.depth, spec.height])
      // y축 회전각으로 +z(정면)를 돌린 방향이 2D 정면 방향과 같다
      const dir = [Math.round(Math.sin(f.rotationY)) + 0, Math.round(Math.cos(f.rotationY)) + 0]
      expect(dir).toEqual([...front[item.rotation]])
    }
  })
})
