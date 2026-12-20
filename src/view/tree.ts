import { DAY, HZ } from '../engine/config.ts'
import type { Ancestor } from '../lineage.ts'
import { drawPortrait } from './cells.ts'
import { duration } from './inspector.ts'

// Albero genealogico a grafo: in basso l'individuo, sopra genitori e nonni.
// Ogni nodo è un pulsante: un clic sposta la radice su quell'antenato.
const box = document.getElementById('tree')!
const card = document.getElementById('treeCard')!
const NS = 'http://www.w3.org/2000/svg'
const ROW = 76,
  SIZE = 46,
  DEPTH = 2
const day = (tick: number) => 'giorno ' + (1 + Math.floor(tick / (HZ * DAY)))
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
let key = ''
const handlers = { pick: (_: number) => {}, open: (_: number) => {} }

type Placed = { node?: Ancestor; id: number; x: number; level: number; child?: Placed; more: boolean }

export function onTree(pick: (id: number) => void, open: (id: number) => void) {
  handlers.pick = pick
  handlers.open = open
}

export function drawTree(root: number, nodes: Ancestor[], selected: number, tick: number) {
  const signature = JSON.stringify([root, selected, nodes.map((n) => [n.id, n.died, n.caught, n.species])])
  if (signature === key) return
  key = signature
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const width = box.clientWidth || 266
  const placed: Placed[] = []
  // Ogni nodo occupa la sua fetta di larghezza; due genitori se la dividono.
  const place = (id: number, a: number, b: number, level: number, child?: Placed) => {
    const node = byId.get(id)
    const parents = node ? [node.parent, node.father].filter(Boolean) : []
    const p: Placed = { node, id, x: (a + b) / 2, level, child, more: level === DEPTH && parents.length > 0 }
    placed.push(p)
    if (level === DEPTH) return
    parents.forEach((parent, i) => {
      const step = (b - a) / parents.length
      place(parent, a + i * step, a + (i + 1) * step, level + 1, p)
    })
  }
  place(root, 0, width, 0)
  const levels = Math.max(...placed.map((p) => p.level))
  const height = (levels + 1) * ROW + (placed.some((p) => p.more) ? 12 : 0)
  const top = (p: Placed) => height - (p.level + 1) * ROW + 4
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  const line = (d: string, dashed = false) => {
    const path = document.createElementNS(NS, 'path')
    path.setAttribute('d', d)
    if (dashed) path.setAttribute('stroke-dasharray', '2 3')
    svg.append(path)
  }
  const buttons: HTMLElement[] = []
  for (const p of placed) {
    const y = top(p)
    if (p.child) {
      const mid = Math.round(top(p.child) - (ROW - SIZE - 14) / 2 - 3)
      line(`M${Math.round(p.child.x)} ${top(p.child)}V${mid}H${Math.round(p.x)}V${y + SIZE}`)
    }
    if (p.more) line(`M${Math.round(p.x)} ${y}V${y - 12}`, true)
    const button = document.createElement('button')
    button.className = 'node'
    button.style.left = Math.round(p.x - SIZE / 2) + 'px'
    button.style.top = y + 'px'
    const label = document.createElement('small')
    label.textContent = '#' + p.id
    if (p.node) {
      const canvas = document.createElement('canvas')
      canvas.width = 80
      canvas.height = 64
      drawPortrait(canvas, { cells: p.node.cells, color: p.node.color }, 0)
      button.append(canvas)
      button.style.setProperty('--species', hex(p.node.color))
      const gone = p.node.died !== undefined
      button.dataset.state = p.node.caught ? 'caught' : gone ? 'dead' : 'alive'
      const relation =
        p.level === 0
          ? ''
          : p.child?.node?.father === p.id
            ? 'Padre · '
            : p.level === 1
              ? 'Madre · '
              : 'Antenato · '
      button.title =
        relation +
        p.node.species +
        ' · ' +
        (p.node.caught ? 'nel terrario' : gone ? 'morta il ' + day(p.node.died!) : 'viva')
      button.onclick = () => handlers.pick(p.id)
    } else {
      button.dataset.state = 'unknown'
      button.textContent = '?'
      button.disabled = true
      button.title = 'Antenato troppo lontano: non è più nel registro'
    }
    if (p.id === root) button.classList.add('root')
    if (p.id === selected) button.classList.add('selected')
    button.append(label)
    buttons.push(button)
  }
  box.style.height = height + 'px'
  box.replaceChildren(svg, ...buttons)

  // Scheda storica della radice quando non è la creatura selezionata.
  const a = byId.get(root)
  card.hidden = !a || root === selected
  if (!a || root === selected) return
  const gone = a.died !== undefined
  const status = a.caught
    ? 'Ora è nel tuo terrario'
    : gone
      ? 'Vissuta ' + duration((a.died! - a.born) / HZ) + ' · morta il ' + day(a.died!)
      : 'Ancora viva · ' + duration((tick - a.born) / HZ)
  card.replaceChildren()
  const title = document.createElement('b')
  title.textContent = 'Antenato #' + a.id
  const latin = document.createElement('em')
  latin.textContent = a.species
  latin.style.color = hex(a.color)
  const info = document.createElement('span')
  info.textContent = `Nata il ${day(a.born)} · generazione ${a.generation} · ${a.cells.length} cellule`
  const fate = document.createElement('span')
  fate.textContent = status
  const actions = document.createElement('div')
  const back = document.createElement('button')
  back.textContent = 'Torna a #' + selected
  back.onclick = () => handlers.pick(selected)
  actions.append(back)
  if (!gone && !a.caught) {
    const open = document.createElement('button')
    open.textContent = 'Apri scheda'
    open.className = 'action'
    open.onclick = () => handlers.open(a.id)
    actions.append(open)
  }
  card.append(title, latin, info, fate, actions)
}
export function clearTree() {
  key = ''
  box.replaceChildren()
  box.style.height = ''
  card.hidden = true
}
