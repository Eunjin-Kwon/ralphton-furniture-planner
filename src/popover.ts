// 가구를 클릭하면 뜨는 정보창(Figma 오른쪽 패널 형태). 위치·회전 수정과 삭제를 할 수 있다.
import { CATEGORY_LABELS } from '../shared/product.ts'
import type { LayoutItem } from '../shared/types.ts'
import { esc, paint } from './dom.ts'
import { marksOf } from './marks.ts'
import type { State, Store } from './store.ts'

export const rotated = (r: LayoutItem['rotation']) => ((r + 90) % 360) as LayoutItem['rotation']

export function createPopover(store: Store) {
  const el = document.createElement('div')
  el.className = 'popover'
  el.hidden = true
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-label', '가구 정보')
  document.body.append(el)

  const close = () => store.set({ selectedId: null, anchor: null })

  el.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement
    const id = store.get().selectedId
    const value = Number(input.value)
    if (id && (input.name === 'x' || input.name === 'y') && input.value !== '' && Number.isFinite(value)) {
      store.updateItem(id, { [input.name]: value })
    }
  })
  el.addEventListener('click', (e) => {
    const action = (e.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action
    const s = store.get()
    const item = s.items.find((i) => i.id === s.selectedId)
    if (action === 'close') close()
    if (action === 'rotate' && item) store.updateItem(item.id, { rotation: rotated(item.rotation) })
    if (action === 'delete' && item) store.removeItem(item.id)
  })

  // 키보드: R 회전, Delete(맥은 Backspace) 삭제, Esc 닫기
  window.addEventListener('keydown', (e) => {
    const typing = e.target instanceof Element && e.target.closest('input, select, textarea, dialog')
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return
    const s = store.get()
    const item = s.items.find((i) => i.id === s.selectedId)
    if (e.key === 'Escape') close()
    if (!item) return
    if (e.code === 'KeyR') store.updateItem(item.id, { rotation: rotated(item.rotation) })
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      store.removeItem(item.id)
    }
  })

  function render(s: State) {
    const item = s.items.find((i) => i.id === s.selectedId)
    const spec = s.catalog.find((c) => c.id === item?.catalogId)
    el.hidden = !(item && spec && s.anchor)
    if (el.hidden || !item || !spec || !s.anchor) return
    const mark = marksOf(s).get(item.id)
    // 다시 그려도 입력 중이던 칸의 포커스를 지킨다
    const focused = (document.activeElement as HTMLInputElement | null)?.closest('.popover') ? (document.activeElement as HTMLInputElement).name : ''
    paint(
      el,
      `<header><b>${esc(spec.name)}</b><button class="ghost" data-action="close" aria-label="닫기">✕</button></header>
      <dl>
        <dt>종류</dt><dd>${esc(CATEGORY_LABELS[spec.category] ?? spec.category)}</dd>
        <dt>크기</dt><dd>폭 ${spec.width} × 깊이 ${spec.depth} × 높이 ${spec.height}cm</dd>
        <dt>가격</dt><dd>${spec.price.toLocaleString('ko-KR')}원</dd>
      </dl>
      <div class="row"><label>x <input name="x" type="number" step="5" value="${item.x}"></label><label>y <input name="y" type="number" step="5" value="${item.y}"></label></div>
      <div class="row"><span>회전 ${item.rotation}°</span><button class="ghost" data-action="rotate">90° 회전 (R)</button><button class="danger" data-action="delete">삭제</button></div>
      ${mark ? `<ul class="rules ${mark.level}">${mark.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="muted">어긴 규칙 없음</p>'}`,
    )
    if (focused) el.querySelector<HTMLInputElement>(`[name="${focused}"]`)?.focus()
    el.style.left = `${Math.max(8, Math.min(s.anchor.x + 16, window.innerWidth - el.offsetWidth - 8))}px`
    el.style.top = `${Math.max(8, Math.min(s.anchor.y - 20, window.innerHeight - el.offsetHeight - 8))}px`
  }
  store.subscribe(render)
}
