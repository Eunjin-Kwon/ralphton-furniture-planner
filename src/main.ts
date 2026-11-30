import './style.css'
import { api } from './api.ts'
import { createChat } from './chat.ts'
import { $ } from './dom.ts'
import { createPanel } from './panel.ts'
import { createPopover } from './popover.ts'
import { createStore } from './store.ts'
import { createView2d } from './view2d.ts'
import { createView3d } from './view3d.ts'

$('#app').innerHTML = `
  <header class="topbar">
    <span class="logo" aria-hidden="true">⌂</span>
    <div><strong>우리집 배치</strong><small>평면도를 올리고, 가구를 실제 크기로 놓아 보세요</small></div>
    <ol class="steps"><li>평면도 올리기</li><li>가구 놓기</li><li>2D·3D 확인</li></ol>
  </header>
  <aside id="panel"></aside>
  <main id="view2d" aria-label="2D 평면도"></main>
  <section id="view3d" aria-label="3D 시뮬레이터"></section>`

let panel: ReturnType<typeof createPanel> | undefined
const store = createStore({ saveLayout: api.saveLayout, onError: (e) => panel?.say(`저장 실패: ${e.message}`) })
panel = createPanel($('#panel'), store)
const view2d = createView2d($('#view2d'), store)
createView3d($('#view3d'), store, view2d.setWalker)
createPopover(store)
createChat(store)

// 새로고침 직전에 대기 중인 저장을 보낸다
window.addEventListener('pagehide', () => void store.flush())

async function start() {
  const [catalog, { plans, lastPlanId }] = await Promise.all([api.catalog(), api.plans()])
  store.set({ catalog, plans })
  store.loadPlan(await api.selectPlan(lastPlanId))
}
start().catch((e: Error) => panel?.say(e.message))
