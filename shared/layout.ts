// 가구를 놓고 옮기는 계산
import { pointInPolygon, type Rect } from './geometry.ts'
import { roomArea } from './plan.ts'
import type { CatalogItem, LayoutItem, Plan, Point, Room } from './types.ts'

const GRID = 5 // 이동 단위(cm)
const WALL_SNAP = 10 // 벽에서 이 거리 안이면 붙는다(cm)

type Size = Pick<CatalogItem, 'width' | 'depth'>

/** 위에서 본 바닥 직사각형. 90·270도면 가로가 depth, 세로가 width */
export function footprint(item: Pick<LayoutItem, 'x' | 'y' | 'rotation'>, spec: Size): Rect {
  const turned = item.rotation % 180 !== 0
  const w = turned ? spec.depth : spec.width
  const d = turned ? spec.width : spec.depth
  return { x1: item.x - w / 2, y1: item.y - d / 2, x2: item.x + w / 2, y2: item.y + d / 2 }
}

export const largestRoom = (plan: Plan): Room => plan.rooms.reduce((a, b) => (roomArea(b) > roomArea(a) ? b : a))

export function roomCenter(room: Room): Point {
  const xs = room.polygon.map((p) => p.x)
  const ys = room.polygon.map((p) => p.y)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}

/** 새 가구는 선택한 방(없으면 가장 넓은 방)의 가운데에 놓는다 */
export function addToRoom(plan: Plan, items: LayoutItem[], spec: CatalogItem, roomId: string | null): LayoutItem {
  const room = plan.rooms.find((r) => r.id === roomId) ?? largestRoom(plan)
  let n = 1
  while (items.some((i) => i.id === `${spec.id}-${n}`)) n++
  return { id: `${spec.id}-${n}`, catalogId: spec.id, ...roomCenter(room), rotation: 0 }
}

/** 끌어 옮길 위치를 5cm 단위로 맞추고, 지금 있는 방의 벽에 10cm 안이면 벽에 붙인다 */
export function snapPosition(plan: Plan, spec: Size, rotation: LayoutItem['rotation'], target: Point): Point {
  const at = { x: Math.round(target.x / GRID) * GRID, y: Math.round(target.y / GRID) * GRID }
  const room = plan.rooms.find((r) => pointInPolygon(at, r.polygon))
  if (!room) return at
  const r = footprint({ ...at, rotation }, spec)

  // 한 축에서 가장 가까운 벽까지의 보정값
  const adjust = (axis: 'x' | 'y') => {
    const other = axis === 'x' ? 'y' : 'x'
    const [lo, hi] = axis === 'x' ? [r.x1, r.x2] : [r.y1, r.y2]
    const [from, to] = axis === 'x' ? [r.y1, r.y2] : [r.x1, r.x2]
    let best = 0
    let distance = WALL_SNAP + 0.001
    room.polygon.forEach((a, i) => {
      const b = room.polygon[(i + 1) % room.polygon.length]
      if (a[axis] !== b[axis]) return // 이 축에 수직인 변만
      if (Math.max(a[other], b[other]) <= from || Math.min(a[other], b[other]) >= to) return
      for (const edge of [lo, hi]) {
        const delta = a[axis] - edge
        if (Math.abs(delta) < distance) [best, distance] = [delta, Math.abs(delta)]
      }
    })
    return best
  }
  return { x: at.x + adjust('x'), y: at.y + adjust('y') }
}
