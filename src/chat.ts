// 오른쪽 아래 채팅창. 말로 요청하면 Claude가 정한 배치를 데이터 원본(store)에 적용한다.
import { applyOps } from '../shared/chat.ts'
import { api } from './api.ts'
import { $, esc, paint } from './dom.ts'
import type { State, Store } from './store.ts'

const EXAMPLES = ['작은방 1을 아기 방으로 꾸며 줘', '거실에 소파와 TV장을 놓아 줘']

export function createChat(store: Store) {
  const root = document.createElement('div')
  root.className = 'chat'
  root.innerHTML = `
    <button class="chat-toggle" data-chat="toggle">💬 말로 배치하기</button>
    <section class="chat-box" hidden aria-label="말로 가구 배치">
      <header><b>말로 가구 배치</b><button class="ghost" data-chat="toggle" aria-label="접기">✕</button></header>
      <div class="chat-log" aria-live="polite"></div>
      <div class="chat-examples">${EXAMPLES.map((t) => `<button class="chip" data-chat="example">${t}</button>`).join('')}</div>
      <form><input name="message" maxlength="500" autocomplete="off" placeholder="예: 안방에 침대와 옷장 놓아 줘" aria-label="배치 요청"><button>보내기</button></form>
    </section>`
  document.body.append(root)
  const box = $<HTMLElement>('.chat-box', root)
  const log = $<HTMLElement>('.chat-log', root)
  const input = $<HTMLInputElement>('input', root)
  const messages: { from: 'me' | 'ai' | 'error'; text: string }[] = []
  let busy = false

  const send = async (message: string) => {
    const s = store.get()
    if (busy || !s.plan || !s.loggedIn || !message.trim()) return
    busy = true
    messages.push({ from: 'me', text: message })
    input.value = ''
    render(store.get())
    const asked = { planId: s.planId, plan: s.plan }
    try {
      const result = await api.chat({ plan: s.plan, items: s.items, message })
      const now = store.get()
      if (now.planId !== asked.planId || now.plan !== asked.plan) throw new Error('기다리는 동안 도면이 바뀌어 결과를 적용하지 않았어요')
      // 기다리는 동안 옮긴 가구를 잃지 않게, 지금 배치에 할 일만 적용한다
      if (result.ops.length) store.setItems(applyOps(now.items, result.ops, now.catalog))
      const count = (op: string) => result.ops.filter((o) => o.op === op).length
      const summary = result.ops.length ? `\n(추가 ${count('add')} · 이동 ${count('move')} · 삭제 ${count('remove')})` : ''
      const dropped = result.dropped.length ? `\n규칙에 맞는 자리를 못 찾아 놓지 않은 것:\n- ${result.dropped.join('\n- ')}` : ''
      messages.push({ from: 'ai', text: `${result.reply || '처리했어요.'}${summary}${dropped}` })
    } catch (e) {
      messages.push({ from: 'error', text: (e as Error).message })
    } finally {
      busy = false
      render(store.get())
    }
  }

  root.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-chat]')
    if (el?.dataset.chat === 'toggle') {
      box.hidden = !box.hidden
      $<HTMLElement>('.chat-toggle', root).hidden = !box.hidden
      if (!box.hidden) input.focus()
    }
    if (el?.dataset.chat === 'example') send(el.textContent!)
  })
  root.addEventListener('submit', (e) => {
    e.preventDefault()
    send(input.value)
  })

  function render(s: State) {
    const off = busy || !s.loggedIn || !s.plan
    input.disabled = off
    root.querySelectorAll<HTMLButtonElement>('form button, .chip').forEach((b) => (b.disabled = off))
    const before = log.innerHTML.length
    paint(
      log,
      (messages.length ? '' : `<p class="muted">${s.loggedIn ? '원하는 배치를 말로 알려 주세요. 규칙을 어기는 자리는 피해서 놓아요.' : '로그인하면 쓸 수 있어요.'}</p>`) +
        messages.map((m) => `<p class="bubble ${m.from}">${esc(m.text)}</p>`).join('') +
        (busy ? '<p class="bubble ai"><span class="spinner"></span>배치를 생각하는 중…</p>' : ''),
    )
    if (log.innerHTML.length !== before) log.scrollTop = log.scrollHeight
  }
  store.subscribe(render)
  render(store.get())
}
