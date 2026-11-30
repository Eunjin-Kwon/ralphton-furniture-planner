// 왼쪽 컨트롤 패널: 계정 연결, 도면 선택·업로드, 축척 보정
import { scalePlan, wallLength } from '../shared/plan.ts'
import { api, readImage, type ImageUpload } from './api.ts'
import { createDecorPanel } from './decorPanel.ts'
import { $, esc, paint } from './dom.ts'
import { createFurniturePanel } from './furniturePanel.ts'
import { marksOf } from './marks.ts'
import type { State, Store } from './store.ts'

type Job = { status: 'idle' } | { status: 'running'; since: number } | { status: 'error'; message: string }

export function createPanel(root: HTMLElement, store: Store) {
  root.innerHTML = `
    <h1>가구 배치 시뮬레이터</h1>
    <section><h2>Claude 계정</h2><div id="auth"></div></section>
    <section><h2>도면</h2>
      <div id="plan-select"></div>
      <label class="file">평면도 이미지 올리기<input id="plan-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
      <div id="convert"></div>
    </section>
    <section><h2>축척 보정</h2><div id="scale"></div></section>
    <section><h2>위반·주의</h2><div id="violations"></div></section>
    <div id="decor"></div>
    <div id="furniture"></div>
    <div id="message" role="status"></div>`

  let convert: Job = { status: 'idle' }
  let lastImage: ImageUpload | null = null
  let loginWaiting = false
  let message = ''

  const say = (text: string) => {
    message = text
    render(store.get())
  }
  const guard = (task: () => Promise<unknown>) => task().catch((e: Error) => say(e.message))

  // ---- 계정 ----
  const checkAuth = async () => {
    const { loggedIn } = await api.auth()
    store.set({ loggedIn })
    return loggedIn
  }
  const login = () =>
    guard(async () => {
      await api.login()
      loginWaiting = true
      say('')
      // 브라우저에서 로그인이 끝날 때까지 2분 동안 상태를 다시 확인한다
      for (let i = 0; i < 40 && loginWaiting; i++) {
        await new Promise((r) => setTimeout(r, 3000))
        if (await checkAuth()) break
      }
      loginWaiting = false
      say('')
    })

  // ---- 도면 ----
  const refreshPlans = async () => {
    const { plans } = await api.plans()
    store.set({ plans })
  }
  const upload = async (image: ImageUpload) => {
    if (convert.status === 'running') return
    lastImage = image
    convert = { status: 'running', since: Date.now() }
    render(store.get())
    // 경과 시간 표시
    const tick = setInterval(() => render(store.get()), 1000)
    try {
      await store.flush()
      const bundle = await api.uploadPlan(image)
      store.loadPlan(bundle)
      convert = { status: 'idle' }
      await refreshPlans()
      say('새 도면을 만들었어요. 크기가 다르면 아래 축척 보정을 써 주세요.')
    } catch (e) {
      convert = { status: 'error', message: (e as Error).message }
    } finally {
      clearInterval(tick)
      render(store.get())
    }
  }

  const selectPlan = (id: string) =>
    guard(async () => {
      await store.flush()
      store.loadPlan(await api.selectPlan(id))
      say('')
    })

  const calibrate = (length: number) =>
    guard(async () => {
      const s = store.get()
      if (!s.plan || !s.selectedWallId || s.preview) return
      const next = scalePlan(s.plan, { plan: s.planId, items: s.items, finishes: s.finishes }, s.selectedWallId, length)
      await store.flush()
      await api.savePlan(s.planId, next.plan, next.layout)
      store.set({ plan: next.plan, items: next.layout.items })
      say(`축척을 보정했어요. 고른 벽의 길이는 ${length}cm예요.`)
    })

  root.addEventListener('click', (e) => {
    const action = (e.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action
    if (action === 'login') login()
    if (action === 'recheck') guard(checkAuth)
    if (action === 'retry' && lastImage) upload(lastImage)
    if (action === 'focus') {
      // 목록에서 누른 가구를 선택하고 정보창을 그 줄 옆에 띄운다
      const row = (e.target as Element).closest<HTMLElement>('[data-id]')!
      const box = row.getBoundingClientRect()
      store.set({ selectedId: row.dataset.id!, anchor: { x: box.right, y: box.top } })
    }
  })
  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement
    if (input.id === 'plan-file' && input.files?.[0]) {
      const file = input.files[0]
      input.value = ''
      guard(async () => upload(await readImage(file)))
    }
    if (input.id === 'plan-list') selectPlan(input.value)
  })
  root.addEventListener('submit', (e) => {
    e.preventDefault()
    const form = e.target as HTMLFormElement
    if (form.id === 'scale-form') calibrate(Number(new FormData(form).get('length')))
  })

  function render(s: State) {
    paint(
      $('#auth', root),
      s.loggedIn === null
        ? '<p class="muted">로그인 상태 확인 중…</p>'
        : `<p class="badge ${s.loggedIn ? 'ok' : 'off'}">${s.loggedIn ? '로그인됨' : '로그인 안 됨'}</p>
           <button data-action="login">Claude 계정 연결</button>
           <button data-action="recheck" class="ghost">다시 확인</button>
           ${loginWaiting ? '<p class="muted">브라우저에서 로그인을 마쳐 주세요…</p>' : ''}
           ${s.loggedIn ? '' : '<p class="muted">로그인해야 이미지를 올릴 수 있어요. 예시 도면은 그대로 쓸 수 있어요.</p>'}`,
    )
    paint(
      $('#plan-select', root),
      `<select id="plan-list" aria-label="도면 선택" ${s.preview ? 'disabled' : ''}>${s.plans
        .map((p) => `<option value="${esc(p.id)}" ${p.id === s.planId ? 'selected' : ''}>${esc(p.name)}</option>`)
        .join('')}</select>`,
    )
    $<HTMLInputElement>('#plan-file', root).disabled = !s.loggedIn || convert.status === 'running' || !!s.preview
    paint(
      $('#convert', root),
      convert.status === 'running'
        ? `<p class="progress"><span class="spinner"></span>평면도를 읽는 중… ${Math.floor((Date.now() - convert.since) / 1000)}초</p>`
        : convert.status === 'error'
          ? `<p class="error">변환 실패: ${esc(convert.message)}</p><button data-action="retry" ${s.loggedIn ? '' : 'disabled'}>다시 시도</button>`
          : lastImage
            ? `<button data-action="retry" class="ghost" ${s.loggedIn && !s.preview ? '' : 'disabled'}>같은 이미지 다시 변환</button>`
            : '',
    )
    const wall = s.plan?.walls.find((w) => w.id === s.selectedWallId)
    paint(
      $('#scale', root),
      s.preview
        ? '<p class="muted">예시를 보는 중에는 보정할 수 없어요.</p>'
        : wall
          ? `<form id="scale-form"><p>고른 벽의 현재 길이: <b>${Math.round(wallLength(wall))}cm</b></p>
             <input name="length" type="number" min="1" step="1" required placeholder="실제 길이(cm)" aria-label="실제 길이(cm)">
             <button>적용</button></form>`
          : '<p class="muted">2D 도면에서 벽을 클릭하면 실제 길이를 넣을 수 있어요.</p>',
    )
    const marks = marksOf(s)
    const nameOf = (id: string) => s.catalog.find((c) => c.id === s.items.find((i) => i.id === id)?.catalogId)?.name ?? id
    paint(
      $('#violations', root),
      marks.size === 0
        ? '<p class="muted">어긴 규칙이 없어요.</p>'
        : `<ul class="violations">${[...marks]
            .sort(([, a], [, b]) => (a.level === b.level ? 0 : a.level === 'violation' ? -1 : 1))
            .map(([id, m]) => `<li class="${m.level}" data-action="focus" data-id="${esc(id)}" tabindex="0"><b>${esc(nameOf(id))}</b>${m.lines.map((l) => `<span>${esc(l)}</span>`).join('')}</li>`)
            .join('')}</ul>`,
    )
    paint($('#message', root), message ? `<p class="muted">${esc(message)}</p>` : '')
  }

  store.subscribe(render)
  createDecorPanel($('#decor', root), store, say)
  createFurniturePanel($('#furniture', root), store, say)
  guard(checkAuth)
  return { say }
}
