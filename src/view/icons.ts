const palette: Record<string, string> = {
  k: '#0b1722',
  d: '#273c50',
  s: '#6e8599',
  l: '#b3ccda',
  w: '#f7fff0',
  g: '#4ed980',
  m: '#a3fb76',
  e: '#21866a',
  a: '#6ef6d4',
  t: '#2ab3ae',
  b: '#5890ee',
  c: '#76dfff',
  n: '#3760a9',
  p: '#b486ff',
  v: '#7954d9',
  y: '#ffe471',
  o: '#f5a444',
  r: '#ec6351',
  h: '#ffac96',
  u: '#9b5348',
}
const patterns: Record<string, string> = {
  book: `
 lllll    lllll
lwwwwwl  lwwwwwl
lwwwwwllwwwwwll
lwpwwwllwwwwwll
lwppwwllwwmmwll
lwwpwwllwmmwwll
lwwwwwllwwgwwll
lwwwwwllwwwwwll
lllllwllwllllll
vvvvvllllvvvvvv
pppppvvvvpppppp
      vv`,
  climate: `
        y
    y  yoy  y
      oyyyo
     oyyyyyo
     oyyyyyo
   ww oyyyo
  wwwwwooo
  wwwwwwwww
 wwwwwwwwwww
 wllllllllll
  lcccccccl
   c  c  c
  b  b  b
      c`,
  logo: `
          mm
     e   mgg
    gmmegge
     eegg
    ggggggge
   gmmmmgggge
  gmmwwmmgggge
  gmwwmmggggge
 gmmmmmggggggge
 gmgkkggggkkgge
 gggkkggggkkgge
 ggggggkkggggge
  egggggggggge
   eeeeeeeeee
`,
  sun: `
      y
  y   y   y
   y     y
     ooo
    oyyyo
   oywyyyo
yy oyyyyyo yy
   oyyyyyo
    oyyyo
     ooo
   y     y
  y   y   y
      y`,
  moon: `
    wwl
   wwl    y
  wwl
 wwll
 wwll
 wwll     l
  wwllllll
   llllll`,
  population: `
    cccccc
   cwwccccc
  cwwccccccb
  cccccccccb
 cckkccckkccb
 cckkccckkccb
 cccccccccccb
 bccccccccbbb
  bbbbbbbbbb
   bb    bb`,
  dna: `
 p         v
 ppppppppppv
 pp       vv
  pppppppvv
   pp   vv
    pp vv
     pvv
    vvpw
   vv  pp
  vvppppppp
 vv        p
 vpppppppppp
 v         p`,
  pause: `www  www
www  www
www  www
www  www
www  www
www  www
www  www
www  www
www  www`,
  play: `ww
wwww
wwwwww
wwwwwwww
wwwwwwwww
wwwwwwww
wwwwww
wwww
ww`,
  gear: `
     lll
 ll  www  ll
 lwwwwwwwwwl
  wwwlllllw
  wwll  llw
 lwwl    lwll
 lwwl    lwll
 lwwl    lwll
  wwll  llw
  wwwlllllw
 lwwwwwwwwwl
 ll  lll  ll
     lll`,
  observe: `
    lllll
  llwwwwwll
 lwcccccccll
 lwcwwcbbbll
lwccwccbbbnll
lwccccbbbbnll
lwcccbbbbbnll
lwccbbbbbbnll
lwbbbbbbnnnll
 lwbbnnnnnll
 lllwwwwwllll
   lllllllyyuu
           uoou
            uoou
             uoo
              uu`,
  feed: `
       u   mmgg
        u mmgge
        u  ee
    hrrrurrhh
  hwwhhrrrrrrr
 hwwhrrrrrrrrru
 hwhrrrrrrrrrru
 hhrrrrrrrrrrru
 rrrrrrrrrrrruu
 rrrrrrrrrrrruu
  rrrrrrrrrruu
  urrrrrrrruuu
   uurrrruuuu
    uuuu uuu`,
  touch: `
    ll
   lwwl
   lwwl
   lwwlll
   lwwlwwlll
   lwwlwwlwwll
   lwwlwwlwwlwl
ll lwwwwwwwwwwl
lwlwwwwwwwwwwwl
lwwwwwwwwwwwwwl
 lwwwwwwwwwwwll
  lwwwwwwwwwwl
   lwwwwwwwwll
    lllllllll
    ccccccccb
    bbbbbbbbb`,
  seed: `
          mmmmm
         mmgggm
         mgggme
         gggee
 mmmmm  g ee
 mmgggm g
  mggggmg
   eeeemg
       mg
       mg
     ooygg
   uoooyooou
  uooouuuooou
 uuuuuuuuuuuuu`,
  net: `
          wwwwwwww
        wwccccccccww
       wc          cw
       tw          wt
       tcwwccccccwwct
       tcttwwwwwwttct
      oytct  ct  tct
     oyu t tc  ct t
    oyu  tct tt tct
   oyu    tct  tct
  oyu      ttcttt
 oyu        tttt
oyu
yu
u`,
  terrarium: `
       ww
     wwccww
   wwccwwbcww
  wccwbbbcbbcw
 wccwbbbbbcbcbs
wccwbbbbbbbcbbsw
wwwwwwwwwwwwwwww
wbwdddddgggmddbs
wbwdddddgmggddbs
wbddmmgdmggdddbs
wbddgggggdddddbs
wbddeegeedddddbs
wbdddddgddddddbs
wyyyyyygyyyyyyys
suuuuuuuuuuuuuus
 ss          ss`,
  market: `
 kkkkkkkkkkkkkk
krrwwrrwwrrwwrrk
krrwwrrwwrrwwrrk
rrrwwrrwwrrwwrrr
rrrwwrrwwrrwwrrr
hhhllhhllhhllhhh
 hh ll hh ll hh
 uo          ou
 uo  gg  ww  ou
 uo gmmg wwl ou
 uo ggge wll ou
yyyyyyyyyyyyyyyy
oooooooooooooooo
 uouuouuouuouuo
 uouuouuouuouuo
 uuuuuuuuuuuuuu`,
  coin: `
   ooooo
  oyyyyyo
 oywwyyyyo
oywyooyyyyo
oyyowyoyyyo
oyyoyyoyyyo
oyyyoooyyyo
oyyyyyyyooo
 oyyyyyooo
  oooooou
   uuuuu`,
  sprig: `
       mmmm
      mmggg
      mgggg
     gggg
 mmm g
  mggg
   ggg
     g
     g`,
  journal: `
  uoooooooooo
 uyhhhhhhhhou
 uoyrrrrrrrou
 uoyrryyyrrou
 uoyrryyyrrou
 uoyrrrrrrrou
 uoyrrrrrrrou
 uoyrrrrrrrou
 uoyrrrrrrrou
 uuuuuuuuuuuu
 ulwwwwwwwwlu
 uwwwwbbwwwlu
 uuuuubbuuuuu
      bb`,
  help: `
   wwwww
  ww   ww
 ww     ww
        ww
       ww
     www
    ww
    ww

    ww
    ww`,
  plus: `    ww
    ww
    ww
    ww
wwwwwwwwww
wwwwwwwwww
    ww
    ww
    ww
    ww`,
  minus: `wwwwwwwwww
wwwwwwwwww`,
  focus: `
wwww    wwww
wwww    wwww
ww        ww
ww        ww
     ww
    wwww
    wwww
     ww
ww        ww
ww        ww
wwww    wwww
wwww    wwww`,
  close: `ww      ww
www    www
 www  www
  wwwwww
   wwww
   wwww
  wwwwww
 www  www
www    www
ww      ww`,
}

export function paint(pattern: string, colors: Record<string, string>) {
  const rows = pattern.replace(/^\n|\n$/g, '').split('\n')
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(...rows.map((r) => r.length))
  canvas.height = rows.length
  const ctx = canvas.getContext('2d')!
  rows.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      if (!colors[letter]) return
      ctx.fillStyle = colors[letter]
      ctx.fillRect(x, y, 1, 1)
    }),
  )
  return canvas
}
export const netArt = paint(patterns.net, palette)
export const icons: Record<string, string> = Object.fromEntries(
  Object.entries(patterns).map(([name, pattern]) => [name, paint(pattern, palette).toDataURL()]),
)

// Cursore del mondo ingrandito senza sfocature, con la punta al centro del cerchio.
export function cursor(name: string, scale = 2) {
  const source = paint(patterns[name], palette)
  const canvas = document.createElement('canvas')
  canvas.width = source.width * scale
  canvas.height = source.height * scale
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const [x, y] = name === 'net' ? [14, 3] : [9, 5]
  return `url(${canvas.toDataURL()}) ${x * scale} ${y * scale}, crosshair`
}

export function icon(name: string) {
  return `<img alt="" draggable="false" class="icon ${name}" src="${icons[name]}">`
}
