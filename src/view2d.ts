// 가운데 2D 화면. 상태를 읽어 SVG를 다시 그리고, 끌어 옮기기·클릭을 상태에 적는다.
import { snapPosition } from '../shared/layout.ts'
import { $, paint } from './dom.ts'
import { marksOf } from './marks.ts'
import { planViewBox, renderFurniture, renderPlan } from './render2d.ts'
import type { State, Store } from './store.ts'
import { hideTooltip, showTooltip } from './tooltip.ts'

const CLICK_SLOP = 4 // 이보다 많이 움직이면 클릭이 아니라 드래그

export function createView2d(root: HTMLElement, store: Store) {
  root.innerHTML = `<div class="view-title">2D 평면도</div>
    <div class="view-help">끌어서 이동 · R: 90도 회전 · Delete: 삭제 · 방/벽 클릭: 선택</div>
    <svg id="svg2d" preserveAspectRatio="xMidYMid meet"><g id="layer-plan"></g><g id="layer-furniture"></g><g id="layer-walker"></g></svg>`
  const svg = $<SVGSVGElement>('#svg2d', root)

  /** 화면 좌표(px) → 도면 좌표(cm) */
  const toPlan = (e: PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
  const closest = (e: Event, name: 'item' | 'wall' | 'room') => (e.target as Element).closest<SVGElement>(`[data-${name}]`)?.dataset[name] ?? null

  let press: { x: number; y: number; moved: boolean; itemId: string | null; wallId: string | null; roomId: string | null; dx: number; dy: number } | null = null

  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const itemId = closest(e, 'item')
    const item = store.get().items.find((i) => i.id === itemId)
    const at = toPlan(e)
    press = {
      x: e.clientX, y: e.clientY, moved: false, itemId: item?.id ?? null,
      wallId: closest(e, 'wall'), roomId: closest(e, 'room'),
      // 잡은 점과 가구 중심의 차이를 기억해, 끄는 동안 가구가 튀지 않게 한다
      dx: item ? item.x - at.x : 0, dy: item ? item.y - at.y : 0,
    }
    svg.setPointerCapture(e.pointerId)
    hideTooltip()
  })

  svg.addEventListener('pointermove', (e) => {
    if (!press) {
      const mark = marksOf(store.get()).get(closest(e, 'item') ?? '')
      if (mark) showTooltip(mark.lines, e.clientX, e.clientY)
      else hideTooltip()
      return
    }
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= CLICK_SLOP) return
    press.moved = true
    const { plan, items, catalog, selectedId, anchor } = store.get()
    const item = items.find((i) => i.id === press!.itemId)
    const spec = catalog.find((c) => c.id === item?.catalogId)
    if (!plan || !item || !spec) return
    if (selectedId !== item.id || anchor) store.set({ selectedId: item.id, anchor: null })
    const at = toPlan(e)
    const next = snapPosition(plan, spec, item.rotation, { x: at.x + press.dx, y: at.y + press.dy })
    // 원본(store)을 바꾸면 3D도 같은 순간에 따라 움직인다
    if (next.x !== item.x || next.y !== item.y) store.updateItem(item.id, next)
  })

  svg.addEventListener('pointerup', (e) => {
    const done = press
    press = null
    if (!done || done.moved) return
    if (done.itemId) store.set({ selectedId: done.itemId, anchor: { x: e.clientX, y: e.clientY } })
    else store.set({ selectedWallId: done.wallId, selectedRoomId: done.wallId ? null : done.roomId, selectedId: null, anchor: null })
  })
  svg.addEventListener('pointercancel', () => (press = null))
  svg.addEventListener('pointerleave', hideTooltip)

  function render(s: State) {
    if (!s.plan) return
    const box = planViewBox(s.plan)
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`)
    paint($('#layer-plan', root), renderPlan(s.plan, { wallId: s.selectedWallId, roomId: s.selectedRoomId }, s.finishes))
    paint($('#layer-furniture', root), renderFurniture(s.items, s.catalog, marksOf(s), s.selectedId))
  }
  store.subscribe(render)

  return {
    /** 3D 사람 시점의 위치와 보는 방향을 평면도에 표시한다. null이면 지운다 */
    setWalker(walker: { x: number; y: number; yaw: number } | null) {
      $('#layer-walker', root).innerHTML = walker
        ? `<g class="walker" transform="translate(${walker.x.toFixed(1)} ${walker.y.toFixed(1)}) rotate(${((-walker.yaw * 180) / Math.PI).toFixed(1)})">
            <path class="sight" d="M 0 0 L -60 -100 A 117 117 0 0 1 60 -100 Z"/><circle r="22"/><path class="nose" d="M -9 -4 L 0 -17 L 9 -4"/></g>`
        : ''
    },
  }
}
