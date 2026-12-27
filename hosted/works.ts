// The picture at the top of the page: an impossible loop of factory blocks. Every block sits a little in front of the one
// before it, all the way round, which no real building can do. Drawn here so it stays plain SVG.
const U = 58, C = Math.cos(Math.PI / 6), S = 0.5;
type P = [number, number];
const at = (x: number, y: number, z: number): P => [(x - y) * C * U, ((x + y) * S - z) * U];
const pts = (list: P[], [ox, oy]: P) => list.map(([x, y]) => `${(x + ox).toFixed(1)},${(y + oy).toFixed(1)}`).join(' ');

const TOP: P[] = [at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1)];
const LEFT: P[] = [at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), at(0, 1, 0)];
const RIGHT: P[] = [at(1, 0, 1), at(1, 1, 1), at(1, 1, 0), at(1, 0, 0)];
const OUTLINE: P[] = [at(0, 0, 1), at(1, 0, 1), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0), at(0, 1, 1)];
const onLeft = (a: number, b: number, w: number, h: number): P[] => [at(a, 1, b + h), at(a + w, 1, b + h), at(a + w, 1, b), at(a, 1, b)];
const onRight = (a: number, b: number, w: number, h: number): P[] => [at(1, a, b + h), at(1, a + w, b + h), at(1, a + w, b), at(1, a, b)];
const onTop = (a: number, b: number, w: number, h: number): P[] => [at(a, b, 1), at(a + w, b, 1), at(a + w, b + h, 1), at(a, b + h, 1)];

const SIDE = 4, STEP = 1.32;
/** What each block shows, by its place in the loop. */
const FACES = ['door', 'windows', 'vent', 'windows', 'vent', 'door', 'windows', 'vent', 'windows', 'door', 'vent', 'windows'];

function block(o: P, i: number): string {
  const poly = (c: string, list: P[]) => `<polygon class="${c}" points="${pts(list, o)}"/>`;
  const face = FACES[i % FACES.length];
  const detail = face === 'door' ? poly('hole', onRight(0.34, 0, 0.32, 0.62)) + poly('lit', onLeft(0.2, 0.42, 0.6, 0.24))
    : face === 'windows' ? [0.14, 0.56].map((a) => poly('lit', onLeft(a, 0.46, 0.3, 0.3)) + poly('hole', onRight(a, 0.46, 0.3, 0.3))).join('')
    : [0.24, 0.44, 0.64].map((b) => poly('hole', onRight(0.18, b, 0.64, 0.09))).join('') + poly('lit', onLeft(0.3, 0.3, 0.4, 0.4));
  return `<g class="block b${i}">${poly('top', TOP)}${poly('left', LEFT)}${poly('right', RIGHT)}${poly('hatch', onTop(0.3, 0.3, 0.4, 0.4))}${detail}</g>`;
}

export function works(): string {
  const spots: P[] = [];
  let x = 0, y = 0, z = 0;
  for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) for (let k = 0; k < SIDE; k++) { spots.push(at(x, y, z)); x += dx * STEP; y += dy * STEP; z += dz * STEP; }
  const all = spots.map(block);
  const w = U * 7.4, h = U * 7.6;
  // The first block is drawn again over the last one, but not where the second block covers it.
  const cut = `M-999-999H1999V1999H-999Z M${pts(OUTLINE, spots[1]).replaceAll(' ', ' L')}Z`;
  return `<svg class="works" viewBox="${(-U * 1.4).toFixed(0)} ${(-U * 1.5).toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" role="img" aria-label="Factory blocks joined in an impossible loop: each one stands in front of the last, all the way round">
<defs><clipPath id="cut"><path clip-rule="evenodd" d="${cut}"/></clipPath></defs>
<circle class="sun" cx="${(U * 4.1).toFixed(0)}" cy="${(U * 0.5).toFixed(0)}" r="${(U * 1.05).toFixed(0)}"/>
${all.join('\n')}
<g clip-path="url(#cut)">${all[0]}</g>
</svg>`;
}
