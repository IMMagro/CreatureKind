export const vertex = `#version 300 es
in vec2 aPosition;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uSize;
void main() {
  vPos = aPosition * uSize;
  mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}`

// Ogni conto parte dalle coordinate intere del pixel di terreno e da uno scatto intero di tempo:
// niente sfumature continue e nessuno sfarfallio quando la vista scorre.
// Ogni periodo divide 2560 × 1440, così il disegno prosegue oltre la cucitura del mondo.
export const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uTerrain;
uniform sampler2D uMask;
uniform sampler2D uPattern;
uniform sampler2D uIce;
uniform vec2 uOrigin;
uniform float uZoom;
uniform float uFar;
uniform float uStep;
uniform float uSun;
uniform float uIced;
uniform vec2 uCells;
uniform vec3 uTint;

const ivec2 WORLD = ivec2(2560, 1440);
const float TAU = 6.2831853;

// Dalla schiuma alla riva fino al fondo dell'acqua alta.
const vec3 RAMP[11] = vec3[11](
  vec3(0.55, 0.89, 0.82), vec3(0.34, 0.78, 0.74), vec3(0.22, 0.70, 0.69), vec3(0.16, 0.64, 0.67),
  vec3(0.13, 0.58, 0.64), vec3(0.11, 0.53, 0.61),
  vec3(0.11, 0.46, 0.60), vec3(0.10, 0.41, 0.56), vec3(0.09, 0.36, 0.52), vec3(0.08, 0.32, 0.48),
  vec3(0.07, 0.28, 0.44));
const vec3 ICE[5] = vec3[5](
  vec3(0.94, 0.99, 0.98), vec3(0.79, 0.92, 0.95), vec3(0.70, 0.86, 0.92), vec3(0.61, 0.80, 0.88),
  vec3(0.40, 0.63, 0.78));
const float BAYER[16] = float[16](
  0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);

uint hash(int x, int y) {
  uint n = uint(x) * 0x9E3779B1u ^ uint(y) * 0x85EBCA6Bu;
  n = (n ^ (n >> 15)) * 0xC2B2AE35u;
  return n ^ (n >> 13);
}
float unit(uint n) { return float(n & 1023u) / 1024.0; }
bool iced(ivec2 p) {
  p = (p + WORLD) % WORLD;
  return texelFetch(uIce, ivec2(vec2(p) * uCells / vec2(WORLD)), 0).r > 0.5;
}

void main() {
  // Coordinate del pixel di terreno sotto questo punto; lo scarto minimo evita i pareggi da lontano.
  ivec2 p = ivec2(floor((vPos - uOrigin) / uZoom + 0.001)) % WORLD;
  vec3 base;
  if (uFar > 0.5) {
    p /= 2;
    base = texelFetch(uTerrain, p, 0).rgb;
    p = p * 2 + 1;
  } else base = texelFetch(uTerrain, p, 0).rgb;

  vec2 m = floor(texelFetch(uMask, p, 0).rg * 255.0 + 0.5);
  int biome = int(m.r) >> 6;
  float shore = m.g * 0.25;
  if (biome == 3 || (biome == 2 && shore > 4.0)) {
    finalColor = vec4(base * uTint, 1.0);
    return;
  }

  int step7 = int(uStep);
  float edge = float(int(m.r) & 63);
  vec2 a = vec2(p) * TAU / vec2(WORLD);
  bool near = uFar < 0.5;

  // Ghiaccio: le zone sono quadrate, il bordo si sfrangia di pochi pixel.
  bool ice = false;
  ivec2 q = p;
  if (uIced > 0.5 && (biome > 0 || edge < 3.0)) {
    uint r = hash(p.x / 5, p.y / 4);
    q += ivec2(3.0 * sin(a.yx * vec2(41.0, 67.0)) + 1.5 * sin(a.yx * vec2(131.0, 173.0)));
    q += ivec2(int(r & 3u) - 1, int((r >> 2) & 3u) - 1);
    ice = iced(q);
  }

  // La risacca: un respiro di quattro secondi, sfasato lungo la costa.
  float breath = uStep * TAU / 30.0 + 2.6 * sin(9.0 * a.x + 3.0 * a.y) + 2.0 * sin(5.0 * a.x - 11.0 * a.y);
  float swash = sin(breath);

  if (biome == 2) {
    // Sabbia: velo d'acqua che sale, poi il bagnato che si asciuga a scatti.
    vec3 c = base;
    float reach = 2.7;
    if (ice) {
      if (shore < 1.0 || (shore < 2.0 && (hash(p.x, p.y) & 1u) == 0u)) c = mix(c, ICE[1], 0.6);
    } else if (near && shore < reach) {
      float up = asin(shore / reach);
      float turn = mod(breath, TAU);
      if (turn > up && turn < 3.1416 - up) {
        c = shore + 1.0 > reach * swash ? vec3(0.86, 0.96, 0.87) : mix(c, RAMP[1], 0.62);
      } else {
        float dry = mod(turn - 3.1416 + up, TAU) / (3.1416 + 2.0 * up);
        c *= dry < 0.4 ? vec3(0.74, 0.76, 0.80) : dry < 0.75 ? vec3(0.87, 0.88, 0.90) : vec3(1.0);
      }
    }
    finalColor = vec4(c * uTint, 1.0);
    return;
  }

  // Canne e ninfee cotte nel terreno restano sopra l'acqua.
  if (base.b < 0.47 && base.b < base.g * 1.1) {
    finalColor = vec4(base * uTint, 1.0);
    return;
  }

  float bayer = (BAYER[(p.y & 3) * 4 + (p.x & 3)] + 0.5) / 16.0;
  // Chiazze larghe e lente: spezzano la regolarità di tutto il resto.
  float patches = (sin(7.0 * a.x + 5.0 * a.y + uStep * 0.021) + sin(11.0 * a.x - 8.0 * a.y - uStep * 0.027)
    + sin(-5.0 * a.x + 17.0 * a.y + 2.0)) / 3.0;
  ivec2 frame = ivec2(step7 & 7, (step7 >> 3) & 3) * 160;

  if (ice && biome == 1) {
    bool broken = edge < 2.5 && (hash(p.x / 4, p.y / 3) & 7u) < (edge < 1.0 ? 5u : 2u);
    if (!broken) {
      float slab = floor(texelFetch(uPattern, p % 160, 0).g * 255.0 + 0.5);
      float tone = floor(slab / 64.0);
      float crack = (slab - tone * 64.0) * 0.25;
      float depth = shore / (shore + edge + 1.0);
      int i = 1 + int(clamp(floor(tone * 0.6 + depth * 1.0 + patches * 0.4 + bayer * 0.15 + 0.1), 0.0, 2.0));
      uint r = hash(p.x / 10, p.y / 8);
      if (near) {
        if (crack < 1.0 && (r & 3u) != 0u) i = 4;
        else if (crack < 2.2 && (r & 3u) == 1u) i = 0;
        // Graffi chiari in diagonale.
        ivec2 cell = p / ivec2(40, 20), s = p % ivec2(40, 20);
        uint g = hash(cell.x + 91, cell.y);
        int k = s.x + 2 * s.y - 24 - int(g & 15u);
        if ((g & 0x300u) == 0u && (k == 0 || k == 1 || k == 5) && s.y > 4 && s.y < 14) i = 0;
      }
      bool rim = edge < 1.5 || !iced(q + ivec2(2, 0)) || !iced(q - ivec2(2, 0)) || !iced(q + ivec2(0, 2))
        || !iced(q - ivec2(0, 2));
      if (rim || shore < 1.0 + bayer) i = 0;
      finalColor = vec4(ICE[i] * uTint, 1.0);
      return;
    }
  }

  // Livello nella scala dei colori, a fasce con retino solo sui passaggi.
  float level;
  if (biome == 1) {
    level = 1.6 + 3.4 * shore / (shore + edge + 1.0) - 0.45 * patches;
    level = clamp(floor(level + (bayer - 0.5) * 0.3), 1.0, 5.0);
  } else {
    level = 6.0 + 3.6 * (1.0 - exp(-edge / 17.0)) - 0.5 * patches;
    level = clamp(floor(level + (bayer - 0.5) * 0.16 + 0.2), 6.0, 10.0);
  }
  int i = int(level);
  float day = smoothstep(0.1, 0.8, uSun);
  vec3 glow = vec3(0.0);
  float shine = 0.0;

  if (ice) {
    // Acqua ferma fra i pezzi di lastra e ombra del bordo.
    i = min(i + 1, 10);
  } else {
    if (biome == 1 && near) {
      // Caustiche: archi sottili che si aprono dove batte la luce, piegati per non sembrare crepe.
      ivec2 s = p + ivec2(floor(2.5 * sin(a.yx * vec2(48.0, 80.0)) + 1.5 * sin(a * vec2(112.0, 63.0)))) + 160;
      float line = texelFetch(uPattern, s % 160 + frame, 0).r * 10.625;
      float open = (0.2 + 1.1 * patches) * (1.3 - 0.8 * shore / (shore + edge + 1.0)) * (0.45 + 0.55 * day);
      float torn = 0.55 + 0.45 * sin(float(p.x) * TAU / 32.0 + 3.0 * sin(float(p.y) * TAU / 20.0) + uStep * 0.09);
      if (line < 1.7 * open * torn) i = max(1, i - 1);
    }
    if (biome == 0) {
      // Onde lunghe e rade: una cresta chiara con il cavo scuro sotto.
      int drift = step7 / 6;
      int y = p.y + int(floor(3.0 * sin(16.0 * a.x + uStep * 0.02) + 1.6 * sin(37.0 * a.x - 6.0 * a.y))) + drift;
      y = (y + 1440) % 1440;
      int row = y / 24;
      int x = (p.x + int(hash(row, 7) & 63u)) % 2560;
      uint r = hash(x / 64, row + 300);
      float live = sin(uStep * 0.045 + unit(r) * TAU);
      float half_ = (8.0 + 20.0 * unit(r >> 10)) * smoothstep(-0.3, 0.7, live);
      float off = abs(float(x % 64) - 32.0);
      int dy = y % 24 - 4 - int((r >> 20) & 15u);
      if ((r & 7u) < 5u && edge > 2.0) {
        if (dy == 0 && off < half_) i = max(6, i - (off < half_ * 0.55 ? 2 : 1));
        else if (dy == -1 && off < half_ * 0.4) i = max(6, i - 1);
        else if (dy == 1 && off < half_ * 0.75) i = min(10, i + 1);
      }
    }
    // Trattini di luce che nascono, si allungano e svaniscono: di giorno il sole, di notte la luna.
    if (near) {
      ivec2 cell = p / ivec2(20, 10), s = p % ivec2(20, 10);
      uint r = hash(cell.x, cell.y);
      int clock = step7 + int(r & 63u);
      uint g = hash(cell.x + clock / 64 * 131, cell.y + 977);
      int age = clock % 64;
      float grow = age < 14 ? sin(float(age) * 0.2244) : 0.0;
      if (grow > 0.05) {
        float len = 0.6 + (1.6 + 2.6 * unit(g >> 9)) * grow;
        float off = abs(float(s.x) - 6.0 - float(g & 7u));
        int dy = s.y - 3 - int((g >> 4) & 3u);
        float rich = unit(g >> 17) - 0.25 * patches;
        if (dy == 0 && off < len) {
          i = max(biome == 1 ? 1 : 5, i - 2);
          // Con il sole basso i riflessi sono di più e caldi; a mezzogiorno pochi e bianchi.
          float low = 1.0 - abs(2.0 * uSun - 1.0);
          if (uSun > 0.25 && rich < 0.11 + 0.3 * low) {
            glow = mix(vec3(0.95, 1.0, 0.93), vec3(1.0, 0.80, 0.55), low);
            shine = grow > 0.8 && off < len - 1.0 ? 0.8 : 0.35;
          } else if (uSun <= 0.25 && rich < 0.14) {
            glow = vec3(0.68, 0.80, 0.95);
            shine = grow > 0.8 && off < len - 1.0 ? 0.5 : 0.22;
          }
        } else if (rich < 0.07 && uSun > 0.7 && age == 7 && off < 0.6 && abs(dy) == 1) {
          glow = vec3(0.95, 1.0, 0.93);
          shine = 0.6;
        }
      }
    }
  }
  vec3 c = RAMP[i];
  // Schiuma: una linea spezzata che respira sulla riva e una che arriva dal largo.
  if (biome == 1 && !ice && shore < 12.0) {
    float chip = unit(hash(p.x / 5, p.y / 4));
    if (near) {
      if (shore < 1.0) c = swash > 0.0 ? RAMP[1] : RAMP[0];
      // Intera quando sale, sfilacciata quando si ritira.
      float line = 1.5 + 0.9 * (1.0 - swash);
      bool rising = cos(breath) > 0.0;
      if (abs(shore - line) < 0.55 && chip < (rising ? 0.62 : 0.3)) c = rising ? vec3(0.86, 0.96, 0.87) : RAMP[0];
      float u = fract((breath - 1.5708) / TAU);
      float front = mix(10.0, 2.0, u);
      if (abs(shore - front) < 0.55 && chip > 0.95 - 0.55 * u) c = u > 0.7 ? RAMP[0] : RAMP[1];
    } else if (shore < 2.0) c = RAMP[0];
  }
  finalColor = vec4(mix(c * uTint, glow, shine), 1.0);
}`
