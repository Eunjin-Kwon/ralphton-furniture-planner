import { describe, expect, test } from 'vitest'
import { doorSwing } from '../shared/geometry.ts'
import { planViewBox, renderPlan } from '../src/render2d.ts'
import type { DoorOpening, Plan } from '../shared/types.ts'
import { examplePlan } from './helpers.ts'

const count = (svg: string, cls: string) => svg.split(`class="${cls}"`).length - 1

describe('필수 2: 2D 도면', () => {
  test('예시 도면은 벽 8, 방 5, 문 5, 창문 5와 방 이름·면적(㎡, 평)을 그린다', () => {
    const svg = renderPlan(examplePlan())
    expect([count(svg, 'wall'), count(svg, 'room'), count(svg, 'door'), count(svg, 'window')]).toEqual([8, 5, 5, 5])
    for (const name of ['작은방 1', '작은방 2', '거실·주방', '욕실', '안방']) expect(svg).toContain(`>${name}<`)
    expect(svg).toContain('14.7㎡ (4.4평)')
  })

  test('예시가 아닌 도면의 미닫이문과 통로를 구분해 그리고, 글자는 그대로 실행되지 않게 감싼다', () => {
    const plan: Plan = {
      name: 't', ceilingHeight: 230,
      walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 600, y: 0 }, thickness: 20 }],
      openings: [
        { id: 's', type: 'sliding-door', wall: 'w', t: 150, width: 100 },
        { id: 'p', type: 'passage', wall: 'w', t: 400, width: 100 },
      ],
      rooms: [{ id: 'r', name: '<img>', polygon: [{ x: 0, y: 10 }, { x: 600, y: 10 }, { x: 600, y: 400 }, { x: 0, y: 400 }] }],
    }
    const svg = renderPlan(plan)
    expect([count(svg, 'sliding-door'), count(svg, 'passage'), count(svg, 'door')]).toEqual([1, 1, 0])
    expect(svg).not.toContain('<img>')
  })

  test('도면 전체가 들어오도록 보기 영역을 자동으로 잡는다', () => {
    const box = planViewBox(examplePlan())
    expect(box.x).toBeLessThan(-10)
    expect(box.x + box.width).toBeGreaterThan(1110)
    expect(box.y + box.height).toBeGreaterThan(810)
  })

  test('문이 열리는 방향: 경첩 위치와 안쪽 방향', () => {
    const plan = examplePlan()
    const entry = plan.openings.find((o) => o.id === 'd-entry') as DoorOpening
    expect(doorSwing(plan, entry)).toEqual({ hinge: { x: 520, y: 0 }, along: { x: 1, y: 0 }, inward: { x: 0, y: 1 }, radius: 100 })
    for (const o of plan.openings) {
      if (o.type !== 'door') continue
      const s = doorSwing(plan, o)
      const room = plan.rooms.find((r) => r.id === o.opensInto)!
      const cx = room.polygon.reduce((a, p) => a + p.x, 0) / room.polygon.length
      const cy = room.polygon.reduce((a, p) => a + p.y, 0) / room.polygon.length
      expect((cx - s.hinge.x) * s.inward.x + (cy - s.hinge.y) * s.inward.y).toBeGreaterThan(0)
    }
  })
})
