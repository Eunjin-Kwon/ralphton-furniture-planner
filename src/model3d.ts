// 도면과 배치를 3D 상자 목록으로 바꾼다(그리기 라이브러리와 무관한 숫자만).
// 좌표: 2D의 x → 3D의 x(좌우), 2D의 y → 3D의 z(앞뒤), 3D의 y는 높이. 단위 cm.
import { findWall, pointInPolygon, pointOnWall } from '../shared/geometry.ts'
import { wallLength } from '../shared/plan.ts'
import type { CatalogItem, Finishes, LayoutItem, Opening, Plan } from '../shared/types.ts'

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
    // 창문 자리는 뚫려 보여도 유리라서 지나갈 수 없다
    const glazed = holes
      .filter((o) => o.type === 'window')
      .map((o) => ({ x: o.x, z: o.z, w: horizontal ? o.width : wall.thickness, d: horizontal ? wall.thickness : o.width }))
    return { id: wall.id, length, thickness: wall.thickness, horizontal, a: wall.a, b: wall.b, boxes, glazed }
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

/**
 * 벽지: 방 안쪽 면에 닿는 벽 조각마다 얇은 판을 붙인다.
 * 벽 조각은 이미 문·창문 자리가 뚫려 있어 판도 그 자리를 피한다.
 */
export function wallpaperPanels(plan: Plan, walls: ReturnType<typeof buildModel>['walls'], finishes: Finishes) {
  const THIN = 0.8
  return plan.rooms.flatMap((room) => {
    const color = finishes[room.id]?.wall
    if (!color) return []
    return room.polygon.flatMap((a, i) => {
      const b = room.polygon[(i + 1) % room.polygon.length]
      const horizontal = a.y === b.y
      if (!horizontal && a.x !== b.x) return []
      const line = horizontal ? a.y : a.x
      const [lo, hi] = [horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y), horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y)]
      // 방이 이 변의 어느 쪽에 있는지
      const mid = (lo + hi) / 2
      const inside = pointInPolygon(horizontal ? { x: mid, y: line + 1 } : { x: line + 1, y: mid }, room.polygon) ? 1 : -1
      return walls
        .filter((w) => w.horizontal === horizontal && Math.abs((horizontal ? w.a.y : w.a.x) - line) <= w.thickness / 2 + 3)
        .flatMap((w) =>
          w.boxes.flatMap((box) => {
            const center = horizontal ? box.x : box.z
            const half = (horizontal ? box.w : box.d) / 2
            const from = Math.max(lo, center - half)
            const to = Math.min(hi, center + half)
            if (to - from <= 0.5) return []
            // 벽 면과 바닥 경계 중 방 쪽으로 더 들어온 자리에 붙여 벽에 묻히지 않게 한다
            const face = (horizontal ? w.a.y : w.a.x) + (inside * w.thickness) / 2
            const at = (inside > 0 ? Math.max(face, line) : Math.min(face, line)) + (inside * THIN) / 2
            const along = (from + to) / 2
            const panel: Box = horizontal
              ? { x: along, y: box.y, z: at, w: to - from, h: box.h, d: THIN }
              : { x: at, y: box.y, z: along, w: THIN, h: box.h, d: to - from }
            return [{ box: panel, color, wallId: w.id }]
          }),
        )
    })
  })
}

const BODY = 18 // 사람 몸의 반지름(cm)

/**
 * 사람 시점에서 한 걸음. 벽 조각(바닥~눈높이에 걸친 것)에 막히면 못 가고,
 * x와 z를 따로 시도해 벽을 따라 미끄러진다. 큰 창은 유리가 있어 막는다.
 */
export function walkStep(walls: ReturnType<typeof buildModel>['walls'], from: { x: number; z: number }, dx: number, dz: number) {
  const blocked = (x: number, z: number) =>
    walls.some((w) => {
      // 문과 통로만 지나갈 수 있다: 바닥에서 150cm 아래에 걸친 조각이 막는다
      const solid = w.boxes.filter((b) => b.y - b.h / 2 < 150)
      if (solid.some((b) => Math.abs(x - b.x) < b.w / 2 + BODY && Math.abs(z - b.z) < b.d / 2 + BODY)) return true
      return w.glazed.some((g) => Math.abs(x - g.x) < g.w / 2 + BODY && Math.abs(z - g.z) < g.d / 2 + BODY)
    })
  const at = { ...from }
  if (!blocked(at.x + dx, at.z)) at.x += dx
  if (!blocked(at.x, at.z + dz)) at.z += dz
  return at
}
