// 벽지·바닥 고르기와, 이름 붙여 저장·불러오기
import { api } from './api.ts'
import { $, esc, paint } from './dom.ts'
import type { Save } from '../shared/types.ts'
import type { State, Store } from './store.ts'

const FLOORS = [['밝은 마루', '#e3c9a0'], ['짙은 마루', '#9b6b43'], ['흰 타일', '#e9edf0'], ['회색 타일', '#aab2bb'], ['베이지 카펫', '#d8cbb8'], ['블루 카펫', '#9fb6d1']]
const WALLS = [['화이트', '#f7f5f0'], ['크림', '#f3e5c3'], ['라이트 그레이', '#cfd4da'], ['세이지', '#a7c4a0'], ['스카이', '#a9cdea'], ['핑크', '#efc3c8'], ['네이비', '#3b4a6b']]

export function createDecorPanel(root: HTMLElement, store: Store, say: (text: string) => void) {
  root.innerHTML = `
    <section><h2>벽지·바닥</h2><p class="muted" id="decor-target"></p><div id="swatches"></div></section>
    <section><h2>내 배치 저장</h2>
      <form id="save-form"><input name="name" maxlength="40" placeholder="예: 아기 방 1안" aria-label="저장 이름"><button>저장</button></form>
      <div id="saves"></div>
      <button type="button" class="danger reset" data-decor="reset">🗑 처음 상태로 비우기</button></section>`
  let saves: Save[] = []
  let loadedFor = ''

  const refresh = async (planId: string) => {
    const list = await api.saves(planId)
    if (store.get().planId !== planId) return
    saves = list
    render(store.get())
  }

  root.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-decor]')
    const s = store.get()
    if (!el || !s.plan) return
    if (el.dataset.decor === 'floor' || el.dataset.decor === 'wall') {
      const rooms = s.selectedRoomId ? [s.selectedRoomId] : s.plan.rooms.map((r) => r.id)
      store.setFinish(rooms, { [el.dataset.decor]: el.dataset.color })
    }
    if (el.dataset.decor === 'reset') {
      if (window.confirm('지금 도면의 가구를 모두 치우고 벽지·바닥도 처음으로 돌릴까요? 저장해 둔 배치는 남아요.')) {
        store.reset()
        say('빈 상태로 돌렸어요.')
      }
    }
    if (el.dataset.decor === 'load') {
      const save = saves.find((x) => x.id === el.dataset.id)
      if (save && window.confirm(`'${save.name}'을(를) 불러올까요? 지금 배치는 저장해 두지 않았다면 사라져요.`)) {
        store.applySave(save)
        say(`'${save.name}'을(를) 불러왔어요.`)
      }
    }
  })
  root.addEventListener('submit', async (e) => {
    e.preventDefault()
    const input = $<HTMLInputElement>('input[name="name"]', root)
    const s = store.get()
    if (s.preview) return
    try {
      const save = await api.addSave(s.planId, { name: input.value, items: s.items, finishes: s.finishes })
      input.value = ''
      await refresh(s.planId)
      say(`'${save.name}'(으)로 저장했어요.`)
    } catch (error) {
      say((error as Error).message)
    }
  })

  function render(s: State) {
    if (s.plan && loadedFor !== s.planId) {
      loadedFor = s.planId
      saves = []
      refresh(s.planId).catch((e: Error) => say(e.message))
    }
    const room = s.plan?.rooms.find((r) => r.id === s.selectedRoomId)
    paint($('#decor-target', root), room ? `적용할 곳: <b>${esc(room.name)}</b>` : '적용할 곳: <b>집 전체</b> (2D에서 방을 클릭하면 그 방만)')
    const row = (kind: 'floor' | 'wall', label: string, list: string[][]) =>
      `<div class="swatch-row"><span>${label}</span>${list
        .map(([name, color]) => `<button class="swatch" data-decor="${kind}" data-color="${color}" style="background:${color}" title="${name}" aria-label="${label} ${name}" aria-pressed="${!!room && s.finishes[room.id]?.[kind] === color}"></button>`)
        .join('')}</div>`
    paint($('#swatches', root), row('floor', '바닥', FLOORS) + row('wall', '벽지', WALLS))
    root.querySelectorAll<HTMLInputElement | HTMLButtonElement>('#save-form input, #save-form button').forEach((el) => (el.disabled = !!s.preview))
    $<HTMLButtonElement>('[data-decor="reset"]', root).disabled = !!s.preview || (s.items.length === 0 && Object.keys(s.finishes).length === 0)
    paint(
      $('#saves', root),
      s.preview
        ? '<p class="muted">예시를 보는 중에는 저장·불러오기를 할 수 없어요.</p>'
        : saves.length
          ? `<ul class="catalog">${saves.map((x) => `<li><span>${esc(x.name)}<small>가구 ${x.items.length}개 · ${new Date(x.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span><button class="ghost" data-decor="load" data-id="${esc(x.id)}">불러오기</button></li>`).join('')}</ul>`
          : '<p class="muted">지금 배치는 자동 저장돼요. 이름을 붙이면 여러 안을 보관할 수 있어요.</p>',
    )
  }
  store.subscribe(render)
}
