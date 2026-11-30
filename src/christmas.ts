// 크리스마스 장식: 거실의 트리와 은색 종, 종을 누르면 캐럴과 음표
import * as THREE from 'three'
import type { Plan } from '../shared/types.ts'
import { largestRoom } from '../shared/layout.ts'

export function createDecoration(plan: Plan) {
  const room = plan.rooms.find((r) => r.name.includes('거실')) ?? largestRoom(plan)
  const xs = room.polygon.map((p) => p.x)
  const ys = room.polygon.map((p) => p.y)
  const group = new THREE.Group()
  // 거실 아래쪽 왼편 구석
  group.position.set(Math.min(...xs) + 70, 0, Math.max(...ys) - 80)
  const add = (geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number, glow = false) => {
    const mesh = new THREE.Mesh(geometry, glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }))
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }
  add(new THREE.CylinderGeometry(8, 10, 30, 12), '#6b4226', 0, 15, 0)
  ;[[55, 70, 60], [43, 62, 100], [30, 52, 136]].forEach(([r, h, y]) => add(new THREE.ConeGeometry(r, h, 20), '#1f7a3d', 0, y, 0))
  add(new THREE.OctahedronGeometry(12), '#ffd54a', 0, 172, 0, true)
  const colors = ['#e5231b', '#ffd54a', '#4aa3ff']
  for (let i = 0; i < 18; i++) {
    const y = 45 + i * 6
    const radius = 52 - i * 2.2
    add(new THREE.SphereGeometry(4.5, 10, 8), colors[i % 3], Math.cos(i * 2.4) * radius, y, Math.sin(i * 2.4) * radius, true)
  }
  // 은색 종: 누르기 쉽게 조금 크게
  const silver = '#d9dde3'
  const bell = [
    add(new THREE.CylinderGeometry(10, 24, 34, 20), silver, 85, 52, 0),
    add(new THREE.SphereGeometry(10, 16, 12), silver, 85, 70, 0),
    add(new THREE.TorusGeometry(26, 3, 10, 24).rotateX(Math.PI / 2), '#f3f5f8', 85, 36, 0),
    add(new THREE.SphereGeometry(7, 12, 10), '#aeb4bd', 85, 28, 0),
    add(new THREE.CylinderGeometry(3, 3, 28, 8), '#b11d2a', 85, 14, 0),
  ]
  bell.forEach((m) => (m.userData.bell = true))
  return group
}

// 징글벨 후렴(저작권이 끝난 곡). [음 높이(Hz), 박자]
const E = 659.25, G = 783.99, C = 523.25, D = 587.33, F = 698.46
const SONG: [number, number][] = [
  [E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
  [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5], [G, 1], [G, 1], [F, 1], [D, 1], [C, 4],
]
let audio: AudioContext | null = null
let timers: number[] = []

/** 누를 때마다 켜고 끈다. 음 하나마다 음표를 띄운다 */
export function toggleCarol(note: () => void, onChange: (playing: boolean) => void) {
  const stop = () => {
    timers.forEach(clearTimeout)
    timers = []
    audio?.close()
    audio = null
    onChange(false)
  }
  if (audio) return stop()
  const context = (audio = new AudioContext())
  let at = 0
  for (const [hz, beats] of SONG) {
    const length = beats * 0.22
    const start = context.currentTime + at
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = 'triangle'
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.001, start)
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, start + length)
    osc.connect(gain).connect(context.destination)
    osc.start(start)
    osc.stop(start + length)
    timers.push(window.setTimeout(note, at * 1000))
    at += length
  }
  timers.push(window.setTimeout(stop, at * 1000 + 300))
  onChange(true)
}

/** 화면의 (x, y)에서 음표가 위로 날아오른다 */
export function floatNote(x: number, y: number) {
  const el = document.createElement('span')
  el.className = 'note'
  el.textContent = ['🎵', '🎶', '🔔', '✨'][Math.floor(Math.random() * 4)]
  el.style.left = `${x + Math.random() * 40 - 20}px`
  el.style.top = `${y}px`
  el.style.setProperty('--drift', `${Math.random() * 120 - 60}px`)
  el.addEventListener('animationend', () => el.remove())
  document.body.append(el)
}
