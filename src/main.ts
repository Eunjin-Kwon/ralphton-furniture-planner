import './style.css'
import { api } from './api.ts'
import { $ } from './dom.ts'
import { createPanel } from './panel.ts'
import { createPopover } from './popover.ts'
import { createStore } from './store.ts'
import { createView2d } from './view2d.ts'
import { createView3d } from './view3d.ts'

$('#app').innerHTML = `
  <aside id="panel"></aside>
  <main id="view2d" aria-label="2D 평면도"></main>
  <section id="view3d" aria-label="3D 시뮬레이터"></section>`

let panel: ReturnType<typeof createPanel> | undefined
const store = createStore({ saveLayout: api.saveLayout, onError: (e) => panel?.say(`저장 실패: ${e.message}`) })
panel = createPanel($('#panel'), store)
createView2d($('#view2d'), store)
createView3d($('#view3d'), store)
createPopover(store)

// 새로고침 직전에 대기 중인 저장을 보낸다
window.addEventListener('pagehide', () => void store.flush())

async function start() {
  const [catalog, { plans, lastPlanId }] = await Promise.all([api.catalog(), api.plans()])
  store.set({ catalog, plans })
  store.loadPlan(await api.selectPlan(lastPlanId))
}
start().catch((e: Error) => panel?.say(e.message))
