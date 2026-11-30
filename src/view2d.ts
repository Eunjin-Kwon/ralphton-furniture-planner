// 가운데 2D 화면. 상태를 읽어 SVG를 다시 그리고, 클릭한 벽·방을 상태에 적는다.
import { $, paint } from './dom.ts'
import { planViewBox, renderPlan } from './render2d.ts'
import type { State, Store } from './store.ts'

export function createView2d(root: HTMLElement, store: Store) {
  root.innerHTML = `<div class="view-title">2D 평면도</div>
    <svg id="svg2d" preserveAspectRatio="xMidYMid meet"><g id="layer-plan"></g></svg>`
  const svg = $<SVGSVGElement>('#svg2d', root)

  svg.addEventListener('click', (e) => {
    const target = e.target as Element
    const wallId = target.closest<SVGElement>('[data-wall]')?.dataset.wall ?? null
    const roomId = target.closest<SVGElement>('[data-room]')?.dataset.room ?? null
    store.set({ selectedWallId: wallId, selectedRoomId: roomId, selectedId: null })
  })

  function render(s: State) {
    if (!s.plan) return
    const box = planViewBox(s.plan)
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`)
    paint($('#layer-plan', root), renderPlan(s.plan, { wallId: s.selectedWallId, roomId: s.selectedRoomId }))
  }
  store.subscribe(render)
}
