import { paint } from './icons.ts'

// Le sagome vengono rasterizzate una sola volta. Le sfumature sono fasce di
// pixel con trasparenze diverse: sotto la nube si leggono ancora suolo e cibo.
function cloud() {
  const lobes = [
    [0, 0, 10, 5], [9, -4, 10, 8], [20, -8, 12, 10],
    [32, -4, 9, 7], [39, 0, 8, 5], [22, 1, 18, 6], [9, 1, 11, 5],
  ]
  const rows: string[] = []
  for (let y = -18; y <= 7; y++) {
    let row = ''
    for (let x = -10; x <= 47; x++) {
      let shade = -1
      for (const [cx, cy, rx, ry] of lobes) {
        const u = (x - cx) / rx
        const v = (y - cy) / ry
        const h = 1 - u * u - v * v
        if (h >= 0) shade = Math.max(shade, 0, Math.sqrt(h) * 0.44 - u * 0.14 - v * 0.48 + 0.4)
      }
      row += shade < 0 ? ' ' : 'dbslw'[Math.min(4, Math.floor(shade * 4))]
    }
    rows.push(row)
  }
  return paint(rows.join('\n'), {
    d: '#2d4d7952', b: '#5d739893', s: '#839fbaa6', l: '#b0c5dc96', w: '#d9e3edc2',
  })
}

const frost = {
  w: '#f5ffff', s: '#cdeffd', c: '#adddec', i: '#68bbd8', b: '#4089b5',
  r: '#79c8f1', t: '#c5f6ff',
}

export const weatherArt = {
  stormCloud: cloud(),
  rainDrop: paint(`
  r
  r
 t
 t
t
t`, frost),
  splash: paint(`
s  s
 tt`, frost),
  snowStar: paint(`
  w
 sws
wwwww
 sws
  w`, frost),
  snowDot: paint('ww\nws', frost),
  floe: paint(`
    wwwwww
  wwsswsssww
 wswwsssssccw
wswsssssccccw
wssccsscccccb
 wcccccicccb
  biiiiiibb
    bbbbb`, frost),
  iceShard: paint(`
   www
 wwsssw
wssccciw
 wcciib
  bbbb`, frost),
  drySoil: paint(`
      t    ta   t
   t taaataaaatt  a
  ataaacacaacaaaat
 taaaacccsccccclaaat
 aacclcccscccccacaa t
taaaccccccsccclcccaa
 tacccclsccscccccaaat
 aacccsscclcssccccaa
t aalccclcccccsaact
  taaccacccclaaca  t
   ttaaaacaaaaat
     a   tata   a`, {
    t: '#dabb5e66', a: '#b0a451a8', c: '#c1984bc9', s: '#84552c9a', l: '#f6ce7a8a',
  }),
}
