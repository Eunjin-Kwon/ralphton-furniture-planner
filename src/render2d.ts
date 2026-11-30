// 도면과 가구를 SVG 글자로 만든다. 좌표 단위는 cm이고, 화면 크기 맞춤은 viewBox가 한다.
import { doorSwing, findWall, pointOnWall, wallDirection } from '../shared/geometry.ts'
import { footprint, roomCenter } from '../shared/layout.ts'
import { areaLabel, roomArea } from '../shared/plan.ts'
import type { CatalogItem, Finishes, LayoutItem, Opening, Plan } from '../shared/types.ts'
import type { Marks } from './marks.ts'
import { esc } from './dom.ts'

export function planViewBox(plan: Plan) {
  const points = [...plan.walls.flatMap((w) => [w.a, w.b]), ...plan.rooms.flatMap((r) => r.polygon)]
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const pad = Math.max(60, (Math.max(...xs) - Math.min(...xs)) * 0.05)
  const x = Math.min(...xs) - pad
  const y = Math.min(...ys) - pad
  return { x, y, width: Math.max(...xs) + pad - x, height: Math.max(...ys) + pad - y }
}

const n = (v: number) => Math.round(v * 100) / 100

function renderOpening(plan: Plan, o: Opening): string {
  const wall = findWall(plan, o)
  const d = wallDirection(wall)
  const from = pointOnWall(wall, o.t - o.width / 2)
  const to = pointOnWall(wall, o.t + o.width / 2)
  // 벽 두께 방향으로 offset만큼 밀린, 개구부 길이의 선
  const line = (offset: number, start = 0, end = 1, cls = '') => {
    const at = (k: number) => ({ x: from.x + (to.x - from.x) * k - d.y * offset, y: from.y + (to.y - from.y) * k + d.x * offset })
    const a = at(start)
    const b = at(end)
    return `<line class="${cls}" x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}"/>`
  }
  // 벽을 개구부만큼 지운다
  const hole = `<line class="hole" x1="${n(from.x)}" y1="${n(from.y)}" x2="${n(to.x)}" y2="${n(to.y)}" stroke-width="${wall.thickness + 1}"/>`
  const th = wall.thickness
  let shape = ''
  if (o.type === 'window') {
    shape = line(-th * 0.3, 0, 1, 'glass') + line(0, 0, 1, 'glass thin') + line(th * 0.3, 0, 1, 'glass')
  } else if (o.type === 'sliding-door') {
    shape = line(-th * 0.2, 0, 0.55, 'panel') + line(th * 0.2, 0.45, 1, 'panel')
  } else if (o.type === 'passage') {
    shape = line(-th / 2, 0, 1, 'dashed') + line(th / 2, 0, 1, 'dashed')
  } else if (o.type === 'door') {
    const s = doorSwing(plan, o)
    const closed = { x: s.hinge.x + s.along.x * s.radius, y: s.hinge.y + s.along.y * s.radius }
    const open = { x: s.hinge.x + s.inward.x * s.radius, y: s.hinge.y + s.inward.y * s.radius }
    // 호가 도는 방향(시계/반시계)
    const sweep = s.along.x * s.inward.y - s.along.y * s.inward.x > 0 ? 1 : 0
    shape =
      `<path class="swing" d="M ${n(closed.x)} ${n(closed.y)} A ${s.radius} ${s.radius} 0 0 ${sweep} ${n(open.x)} ${n(open.y)}"/>` +
      `<line class="leaf" x1="${n(s.hinge.x)}" y1="${n(s.hinge.y)}" x2="${n(open.x)}" y2="${n(open.y)}"/>`
  }
  return `<g class="${o.type}" data-opening="${esc(o.id)}">${hole}${shape}</g>`
}

export function renderPlan(plan: Plan, selected: { wallId?: string | null; roomId?: string | null } = {}, finishes: Finishes = {}): string {
  const rooms = plan.rooms
    .map((r) => {
      const wet = /욕실|화장실|발코니|베란다|다용도/.test(r.name)
      const flags = `${wet ? ' data-wet' : ''}${r.id === selected.roomId ? ' data-selected' : ''}`
      const floor = finishes[r.id]?.floor
      const paint = floor ? ` style="fill:${esc(floor)}"` : ''
      return `<polygon class="room" data-room="${esc(r.id)}"${flags}${paint} points="${r.polygon.map((p) => `${p.x},${p.y}`).join(' ')}"/>`
    })
    .join('')
  const walls = plan.walls
    .map((w) => {
      // 모서리가 비지 않게 양 끝을 두께의 절반만큼 늘린다
      const d = wallDirection(w)
      const h = w.thickness / 2
      const x = Math.min(w.a.x, w.b.x) - h
      const y = Math.min(w.a.y, w.b.y) - h
      const width = Math.abs(d.x) * Math.abs(w.b.x - w.a.x) + w.thickness
      const height = Math.abs(d.y) * Math.abs(w.b.y - w.a.y) + w.thickness
      const flag = w.id === selected.wallId ? ' data-selected' : ''
      return `<rect class="wall" data-wall="${esc(w.id)}"${flag} x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}"/>`
    })
    .join('')
  const openings = plan.openings.map((o) => renderOpening(plan, o)).join('')
  const labels = plan.rooms
    .map((r) => {
      const c = roomCenter(r)
      return `<g class="label"><text class="room-name" x="${n(c.x)}" y="${n(c.y - 4)}">${esc(r.name)}</text><text class="room-area" x="${n(c.x)}" y="${n(c.y + 22)}">${areaLabel(roomArea(r))}</text></g>`
    })
    .join('')
  return rooms + walls + openings + labels
}

/** 가구: 바닥 직사각형, 정면 표시선, 이름. 위반·주의 가구는 테두리 색을 바꾼다 */
export function renderFurniture(items: LayoutItem[], catalog: CatalogItem[], marks: Marks, selectedId: string | null): string {
  // 러그처럼 낮은 가구를 먼저 그려 다른 가구 아래에 깔리게 한다
  const known = items.flatMap((item) => {
    const spec = catalog.find((c) => c.id === item.catalogId)
    return spec ? [{ item, spec }] : []
  })
  known.sort((a, b) => a.spec.height - b.spec.height)
  return known
    .map(({ item, spec }) => {
      const r = footprint(item, spec)
      const w = r.x2 - r.x1
      const h = r.y2 - r.y1
      // 회전 0은 아래, 90은 왼쪽, 180은 위, 270은 오른쪽이 정면
      const inset = 5
      const front = {
        0: [r.x1 + inset, r.y2 - inset, r.x2 - inset, r.y2 - inset],
        90: [r.x1 + inset, r.y1 + inset, r.x1 + inset, r.y2 - inset],
        180: [r.x1 + inset, r.y1 + inset, r.x2 - inset, r.y1 + inset],
        270: [r.x2 - inset, r.y1 + inset, r.x2 - inset, r.y2 - inset],
      }[item.rotation]
      const mark = marks.get(item.id)
      const flags = `${mark ? ` data-level="${mark.level}"` : ''}${item.id === selectedId ? ' data-selected' : ''}`
      const size = Math.max(10, Math.min(18, w / Math.max(3, spec.name.length)))
      return `<g class="furniture" data-item="${esc(item.id)}"${flags}>
        <rect class="body" x="${n(r.x1)}" y="${n(r.y1)}" width="${n(w)}" height="${n(h)}" fill="${esc(spec.color)}"/>
        <line class="front" x1="${n(front[0])}" y1="${n(front[1])}" x2="${n(front[2])}" y2="${n(front[3])}"/>
        <text x="${n(item.x)}" y="${n(item.y + size / 3)}" font-size="${n(size)}">${esc(spec.name)}</text></g>`
    })
    .join('')
}
