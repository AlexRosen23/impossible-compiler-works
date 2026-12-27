// The front page: a live compiler line, and a two-worker counter to break by hand.
import { drawFrame } from '../../wings/compiler/web/src/drawFrame.ts';
import type { PassName, SceneOutput } from '../../wings/compiler/core/index.ts';
import type { Ask } from './engine.worker.ts';
import { race, type Drawn, type Race, type Searched } from './engine.ts';
import flawed from '../../examples/counter-race.witness?raw';
import repaired from '../../examples/counter-atomic.witness?raw';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, text: string, cls = '') => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** One question at a time per slot: a newer one stops the older, and anything over ten seconds is stopped. */
const busy: Record<string, () => void> = {};
function ask<T>(slot: string, question: Ask): Promise<T | null> {
  busy[slot]?.();
  return new Promise((done) => {
    const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    const end = (answer: T | null) => { clearTimeout(timer); w.terminate(); if (busy[slot] === stop) delete busy[slot]; done(answer); };
    const stop = () => end(null);
    const timer = setTimeout(() => end({ ok: false, line: 1, message: 'This took longer than ten seconds, so it was stopped.' } as T), 10_000);
    busy[slot] = stop;
    w.onmessage = (e) => end(e.data as T);
    w.onerror = () => end({ ok: false, line: 1, message: 'The works stopped. Change the program and try again.' } as T);
    w.postMessage(question);
  });
}

// ---- the factory floor ----
const NAMES: Record<PassName, string> = { constfold: 'Early sums', cse: 'Reuse', dce: 'Clear-out', BAD_cse_commute_all: 'The crooked one' };
const source = $<HTMLTextAreaElement>('source'), verdict = $('verdict'), trouble = $('trouble');
let line: PassName[] = [];
let film = 0;

function show(id: string, scene: SceneOutput, frame: number) {
  const canvas = $<HTMLCanvasElement>(id);
  const scale = Math.min(2, (canvas.clientWidth * Math.min(devicePixelRatio, 2)) / scene.width || 1);
  canvas.width = Math.round(scene.width * scale); canvas.height = Math.round(scene.height * scale);
  drawFrame(canvas.getContext('2d')!, scene, scene.frames[frame]?.cmds ?? [], scale);
}
function play(scenes: [string, SceneOutput][]) {
  cancelAnimationFrame(film);
  const frames = scenes[0][1].frames.length;
  const paint = (n: number) => { for (const [id, s] of scenes) show(id, s, n); };
  paint(0);
  if (frames < 2 || still.matches) return;
  let last = -1;
  const tick = (t: number) => { const n = Math.floor(t / 33) % frames; if (n !== last) paint(last = n); film = requestAnimationFrame(tick); };
  film = requestAnimationFrame(tick);
}

async function build(say = true) {
  const passes = [...line];
  const made = await ask<Drawn>('draw', { kind: 'draw', source: source.value, passes });
  if (!made) return;
  trouble.textContent = made.ok ? '' : `Line ${made.line}: ${made.message}`;
  if (!made.ok) { verdict.textContent = ''; return; }
  $('stations').replaceChildren(...made.stations.map((s) => { const li = el('li', ''); li.append(el('b', s.name), el('span', s.made)); return li; }));
  $('right').hidden = made.agree;
  $('pictures').classList.toggle('two', !made.agree);
  play(made.agree ? [['made', made.picture]] : [['made', made.picture], ['expected', made.expected]]);
  if (say) verdict.textContent = !passes.length ? '' : made.agree ? 'The picture is still right.' : 'Wrong picture. A machine on this line broke your program.';
}
function drawLine() {
  $('line').replaceChildren(...(line.length ? line.map((p) => el('span', NAMES[p], p.startsWith('BAD') ? 'chip crooked' : 'chip')) : [el('span', 'No machines on the line yet.')]));
}
$('machines').addEventListener('click', (e) => {
  const pass = (e.target as HTMLElement).closest<HTMLElement>('[data-pass]')?.dataset.pass as PassName | undefined;
  if (!pass) return;
  line = [...line, pass].slice(-6);
  busy.search?.();
  drawLine(); void build();
});
$('clear').addEventListener('click', () => { line = []; busy.search?.(); drawLine(); void build(); });
let typing = 0;
source.addEventListener('input', () => { clearTimeout(typing); busy.search?.(); verdict.textContent = ''; typing = window.setTimeout(() => void build(), 250); });

$('search').addEventListener('click', async () => {
  verdict.textContent = 'Checking every order…';
  const text = source.value;
  const honest = await ask<Searched>('search', { kind: 'search', source: text, crooked: false });
  if (!honest) return;
  const all = honest.ok ? await ask<Searched>('search', { kind: 'search', source: text, crooked: true }) : honest;
  if (!all) return;
  if (!honest.ok || !all.ok) { const bad = honest.ok ? all : honest; verdict.textContent = bad.ok ? '' : `Line ${bad.line}: ${bad.message}`; return; }
  const good = honest.wrong ? `The honest machines can make ${honest.programs} different programs, and ${honest.wrong} draw the wrong picture. That is a bug in the works.`
    : honest.programs === 1 ? 'The honest machines leave this program as it is.'
    : `The three honest machines can make ${honest.programs} different programs, in any order. All of them draw the right picture.`;
  const crooked = all.shortest ? ` Add the crooked one and ${all.wrong} of ${all.programs} go wrong. The shortest way there: ${all.shortest.map((p) => NAMES[p].toLowerCase()).join(', then ')}.`
    : ' The crooked one does no harm to this program: it has no subtraction it can mix up.';
  verdict.textContent = honest.complete && all.complete ? good + crooked : `There were too many versions to finish. ${all.shortest ? 'One order already goes wrong.' : 'None was wrong so far, which is not a promise.'}`;
});

// ---- two workers, one counter ----
const counterView = $('counter'), outcome = $('outcome'), whole = $<HTMLInputElement>('whole');
let game: Race = race(flawed), here = 0, taken: string[] = [], showing = 0;
const move = (who: 'A' | 'B') => game.edges.find((e) => e.from === here && e.action.startsWith(`${who}.`));
const nice = (action: string) => { const [who, what] = action.split('.'); return `${who} ${what === 'read' ? 'reads' : what === 'write' ? 'writes' : 'adds one'}`; };

function says(who: 'A' | 'B'): string {
  const s = game.states[here];
  if (s[`${who}.pc`] === 'done') return 'Finished.';
  return s[`${who}.pc`] === 'read_done' ? `Remembers ${s[`${who}.tmp`]}. Will write ${Number(s[`${who}.tmp`]) + 1}.` : whole.checked ? 'Ready to add one.' : 'Ready to read.';
}
function drawRace() {
  counterView.textContent = String(game.states[here].counter);
  for (const who of ['A', 'B'] as const) {
    $(`${who.toLowerCase()}-says`).textContent = says(who);
    $<HTMLButtonElement>(who.toLowerCase()).disabled = !move(who) || showing > 0;
  }
  $('steps').replaceChildren(...taken.map((t) => el('li', nice(t))));
}
function step(who: 'A' | 'B') {
  const e = move(who);
  if (!e) return;
  here = e.to; taken.push(e.action);
  drawRace();
  if (!move('A') && !move('B')) outcome.textContent = game.bad.includes(here) ? 'One update was lost. Both workers finished, and the counter says 1.' : 'The counter says 2, so nothing was lost.';
}
function restart() { clearInterval(showing); showing = 0; here = 0; taken = []; outcome.textContent = ''; drawRace(); }
$('a').addEventListener('click', () => step('A'));
$('b').addEventListener('click', () => step('B'));
$('again').addEventListener('click', restart);
whole.addEventListener('change', () => { game = race(whole.checked ? repaired : flawed); restart(); });
$('find').addEventListener('click', () => {
  restart();
  const seen = `The checker looked at all ${game.states.length} situations these two workers can get into.`;
  if (!game.shortest) { outcome.textContent = `${seen} None of them loses an update.`; return; }
  const path = [...game.shortest];
  const finish = () => { clearInterval(showing); showing = 0; drawRace(); outcome.textContent = `${seen} This is the shortest way to lose one: ${game.shortest!.length} steps.`; };
  const next = () => { const a = path.shift(); if (a) step(a[0] as 'A' | 'B'); if (!path.length) finish(); };
  if (still.matches) { while (path.length) next(); return; }
  showing = window.setInterval(next, 650);
  drawRace();
});

// ---- the loop at the top: one block lights at a time ----
const blocks = document.querySelectorAll('.works .block');
if (!still.matches && blocks.length) {
  const loop = blocks.length - 1; // the first block is drawn twice
  let n = 0;
  setInterval(() => {
    if (document.hidden) return;
    blocks.forEach((b, i) => b.classList.toggle('on', i % loop === n));
    n = (n + 1) % loop;
  }, 420);
}

drawLine(); drawRace(); void build(false);
