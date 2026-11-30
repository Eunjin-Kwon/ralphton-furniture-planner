import { describe, expect, test } from 'vitest'
import { roomArea, scalePlan, toPyeong, validatePlan, wallLength } from '../shared/plan.ts'
import type { Layout, Plan } from '../shared/types.ts'
import { examplePlan } from './helpers.ts'

describe('필수 1: 도면', () => {
  test('예시 도면은 방 5개이고 방별 면적이 평면도 표기와 같다', () => {
    const plan = validatePlan(examplePlan())
    expect(plan.rooms).toHaveLength(5)
    const areas = Object.fromEntries(plan.rooms.map((r) => [r.name, Math.round(roomArea(r) / 1000) / 10]))
    expect(areas).toEqual({ '작은방 1': 14.7, '작은방 2': 13.2, '거실·주방': 28.7, 욕실: 7.9, 안방: 17 })
    expect(toPyeong(33058)).toBeCloseTo(1, 5)
  })

  test('길이 1100cm 벽에 2200cm를 넣으면 좌표 2배, 면적 4배, 가구 크기와 천장 높이는 그대로', () => {
    const plan = examplePlan()
    const layout: Layout = { plan: 'example', items: [{ id: 'a', catalogId: 'desk', x: 100, y: 200, rotation: 90 }] }
    expect(wallLength(plan.walls.find((w) => w.id === 'w-top')!)).toBe(1100)
    const next = scalePlan(plan, layout, 'w-top', 2200)
    plan.walls.forEach((w, i) => {
      expect(next.plan.walls[i].a).toEqual({ x: w.a.x * 2, y: w.a.y * 2 })
      expect(next.plan.walls[i].b).toEqual({ x: w.b.x * 2, y: w.b.y * 2 })
      expect(next.plan.walls[i].thickness).toBe(w.thickness * 2)
    })
    plan.openings.forEach((o, i) => {
      expect(next.plan.openings[i].t).toBe(o.t * 2)
      expect(next.plan.openings[i].width).toBe(o.width * 2)
    })
    plan.rooms.forEach((r, i) => expect(roomArea(next.plan.rooms[i])).toBeCloseTo(roomArea(r) * 4, 6))
    expect(next.plan.ceilingHeight).toBe(plan.ceilingHeight)
    expect(next.layout.items[0]).toEqual({ id: 'a', catalogId: 'desk', x: 200, y: 400, rotation: 90 })
  })

  test('미닫이문과 통로가 있는 도면도 읽힌다', () => {
    const plan = examplePlan()
    plan.openings.push({ id: 's1', type: 'sliding-door', wall: 'w-bottom', t: 100, width: 80 })
    plan.openings.push({ id: 'p1', type: 'passage', wall: 'w-bottom', t: 900, width: 80 })
    expect(validatePlan(plan).openings).toHaveLength(12)
  })

  const broken: [string, (p: any) => void][] = [
    ['없는 벽 id를 가리키는 문', (p) => (p.openings[0].wall = 'nope')],
    ['방이 빠진 도면', (p) => delete p.rooms],
    ['방이 0개', (p) => (p.rooms = [])],
    ['없는 방으로 열리는 문', (p) => (p.openings[0].opensInto = 'nope')],
    ['꼭짓점이 2개인 방', (p) => (p.rooms[0].polygon = p.rooms[0].polygon.slice(0, 2))],
    ['숫자가 아닌 좌표', (p) => (p.walls[0].a.x = '10')],
    ['사선 벽', (p) => (p.walls[0].b.y = 300)],
  ]
  test.each(broken)('거절: %s', (_name, breakIt) => {
    const plan = examplePlan() as Plan
    breakIt(plan)
    expect(() => validatePlan(plan)).toThrow()
  })
})
