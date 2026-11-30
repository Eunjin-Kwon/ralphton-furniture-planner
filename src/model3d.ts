// 도면과 배치를 3D 상자 목록으로 바꾼다(그리기 라이브러리와 무관한 숫자만).
// 좌표: 2D의 x → 3D의 x(좌우), 2D의 y → 3D의 z(앞뒤), 3D의 y는 높이. 단위 cm.
import { findWall, pointOnWall } from '../shared/geometry.ts'
import { wallLength } from '../shared/plan.ts'
import type { CatalogItem, LayoutItem, Opening, Plan } from '../shared/types.ts'

/** 가운데 좌표와 크기 */
export interface Box {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
}

const DOOR_HEIGHT = 210
const WINDOW_SILL = 90
const WINDOW_HEIGHT = 120

function openingHeights(plan: Plan, o: Opening): { bottom: number; height: number } {
  const cap = plan.ceilingHeight
  if (o.type !== 'window') return { bottom: 0, height: Math.min(DOOR_HEIGHT, cap) }
  // 거실의 큰 창(폭 180cm 이상)은 바닥부터 문 높이까지
  const wall = findWall(plan, o)
  const horizontal = wall.a.y === wall.b.y
  const center = pointOnWall(wall, o.t)
  const reach = wall.thickness / 2 + 5
  const living = plan.rooms.some((r) => {
    if (!r.name.includes('거실')) return false
    const xs = r.polygon.map((p) => p.x)
    const ys = r.polygon.map((p) => p.y)
    return [-reach, reach].some((k) => {
      const x = center.x + (horizontal ? 0 : k)
      const y = center.y + (horizontal ? k : 0)
      return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)
    })
  })
  if (living && o.width >= 180) return { bottom: 0, height: Math.min(DOOR_HEIGHT, cap) }
  return { bottom: WINDOW_SILL, height: Math.min(WINDOW_HEIGHT, cap - WINDOW_SILL) }
}

export function buildModel(plan: Plan, items: LayoutItem[], catalog: CatalogItem[]) {
  const openings = plan.openings.map((o) => {
    const wall = findWall(plan, o)
    const c = pointOnWall(wall, o.t)
    return { id: o.id, type: o.type, wallId: wall.id, x: c.x, z: c.y, t: o.t, width: o.width, horizontal: wall.a.y === wall.b.y, thickness: wall.thickness, ...openingHeights(plan, o) }
  })

  const walls = plan.walls.map((wall) => {
    const length = wallLength(wall)
    const horizontal = wall.a.y === wall.b.y
    const holes = openings.filter((o) => o.wallId === wall.id)
    const boxes: Box[] = []
    // 벽의 [from, to] 구간, [bottom, top] 높이에 상자 하나
    const add = (from: number, to: number, bottom: number, top: number) => {
      if (to - from <= 0.01 || top - bottom <= 0.01) return
      const c = pointOnWall(wall, (from + to) / 2)
      boxes.push({
        x: c.x, z: c.y, y: (bottom + top) / 2, h: top - bottom,
        w: horizontal ? to - from : wall.thickness,
        d: horizontal ? wall.thickness : to - from,
      })
    }
    // 개구부 경계에서 벽을 잘라, 구간마다 뚫리지 않은 높이만 채운다. 양 끝은 모서리를 메운다
    const half = wall.thickness / 2
    const cuts = [...new Set([-half, length + half, ...holes.flatMap((o) => [o.t - o.width / 2, o.t + o.width / 2])])].sort((a, b) => a - b)
    for (let i = 0; i < cuts.length - 1; i++) {
      const [from, to] = [cuts[i], cuts[i + 1]]
      const mid = (from + to) / 2
      let floor = 0
      for (const o of holes.filter((o) => Math.abs(mid - o.t) < o.width / 2).sort((a, b) => a.bottom - b.bottom)) {
        add(from, to, floor, o.bottom)
        floor = Math.max(floor, o.bottom + o.height)
      }
      add(from, to, floor, plan.ceilingHeight)
    }
    return { id: wall.id, length, thickness: wall.thickness, horizontal, a: wall.a, b: wall.b, boxes }
  })

  const furniture = items.flatMap((item) => {
    const spec = catalog.find((c) => c.id === item.catalogId)
    if (!spec) return []
    const turned = item.rotation % 180 !== 0
    return [{
      id: item.id, spec,
      x: item.x, y: spec.height / 2, z: item.y,
      // 회전을 적용한 바닥 크기
      w: turned ? spec.depth : spec.width,
      d: turned ? spec.width : spec.depth,
      h: spec.height,
      // 위에서 볼 때 시계 방향 = y축 음의 방향 회전
      rotationY: (-item.rotation * Math.PI) / 180,
    }]
  })

  return { walls, openings, furniture }
}
