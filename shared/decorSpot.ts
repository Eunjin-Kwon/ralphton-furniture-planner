// 크리스마스 장식(트리와 종)을 가구·벽·문과 겹치지 않는 곳에 놓는다
import { rectInPolygon, rectsOverlap, type Rect } from './geometry.ts'
import { footprint, largestRoom } from './layout.ts'
import { doorSwingHits } from './rules.ts'
import type { CatalogItem, LayoutItem, Plan } from './types.ts'

export interface DecorSpot {
  x: number // 트리 중심
  y: number
  scale: number
}

/** 트리(반지름 약 55)와 오른쪽의 종이 차지하는 바닥 */
export const decorRect = ({ x, y, scale }: DecorSpot): Rect => ({ x1: x - 58 * scale, x2: x + 90 * scale, y1: y - 58 * scale, y2: y + 58 * scale })

/**
 * 지금 자리(keep)가 비어 있으면 그대로 두고, 아니면 거실부터, 아래 왼쪽 구석에 가까운 빈자리를 찾는다.
 * 자리가 좁으면 작게 놓고, 어디에도 없으면 null.
 */
export function findDecorSpot(plan: Plan, items: LayoutItem[], catalog: CatalogItem[], keep?: DecorSpot | null): DecorSpot | null {
  const solid = items.flatMap((item) => {
    const spec = catalog.find((c) => c.id === item.catalogId)
    return spec && spec.height > 2 ? [footprint(item, spec)] : [] // 러그 위에는 놓아도 된다
  })
  const fits = (spot: DecorSpot) => {
    const rect = decorRect(spot)
    return plan.rooms.some((r) => rectInPolygon(rect, r.polygon)) && !solid.some((s) => rectsOverlap(rect, s)) && !doorSwingHits(plan, rect)
  }
  if (keep && fits(keep)) return keep
  const living = plan.rooms.find((r) => r.name.includes('거실')) ?? largestRoom(plan)
  const rooms = [living, ...plan.rooms.filter((r) => r !== living)]
  for (const scale of [1, 0.7, 0.45]) {
    for (const room of rooms) {
      const xs = room.polygon.map((p) => p.x)
      const ys = room.polygon.map((p) => p.y)
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      const spots: DecorSpot[] = []
      for (let x = left + 60 * scale; x <= right - 92 * scale; x += 10) {
        for (let y = bottom - 62 * scale; y >= top + 60 * scale; y -= 10) spots.push({ x, y, scale })
      }
      const distance = (s: DecorSpot) => Math.hypot(s.x - left, bottom - s.y)
      const found = spots.sort((a, b) => distance(a) - distance(b)).find(fits)
      if (found) return found
    }
  }
  return null
}
