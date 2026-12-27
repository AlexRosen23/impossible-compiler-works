// THE IMPOSSIBLE COMPILER WORKS bridge: the Witness wing model-checks the Compiler wing's optimizer.
//
// Question: if the optimizer's passes run in ANY order, ANY number of times (not just the fixed pipeline order),
// can the optimized program ever draw something different from the independent reference interpreter?
//
// How (honest scope, see docs/CROSS_FEATURE_PASS_ORDERS.md):
//   1. Compile a FOLIO seed program to IR with no passes (real lexer, parser, checker, lowering).
//   2. Breadth-first, apply each pass of an alphabet to each IR module (the real `optimize()`, with the IR verifier
//      after every pass). Every distinct IR module is one abstract state. The graph is finite because passes only
//      shrink or rewrite the IR; a cap stops runaway growth and turns the result into INCOMPLETE, never "safe".
//   3. Label every state: generate bytecode (real codegen + bytecode verifier), run the real VM, and compare its scene
//      hash with the reference interpreter's scene hash for the original program (same fixtures, same limits).
//   4. Emit that finite transition system as a WML model (one process, one action per pass) and let the Witness
//      engine search it: invariant OptimizedMatchesReference. A violation comes back as the SHORTEST pass sequence.
//
// The checker does not re-derive FOLIO semantics: edges and labels come from running the real compiler. What the
// Witness engine adds is the exhaustive, order-independent search over the pass-order graph, a shortest
// counterexample, a replayable trace and a tamper-evident receipt. Verdicts cover one seed, its fixtures and limits.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FixtureTable, PassName } from '../wings/compiler/core/index.ts';
import { loadFixtureLibrary } from '../wings/compiler/server/app.ts';
import { compileSource } from '../src/core/model/compile.ts';
import { check, type CheckResult } from '../src/core/engine/check.ts';
import { buildReceipt, type Receipt } from '../src/core/receipt/receipt.ts';
import { BRIDGE_VERSION, MUTANT_ALPHABET, SAFE_ALPHABET, abstractPassOrders as abstract, toWml, type Abstraction } from './abstraction.ts';

export { BRIDGE_VERSION, MAX_PROGRAMS, MUTANT_ALPHABET, SAFE_ALPHABET, toWml, type Abstraction, type ProgramState } from './abstraction.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..');
export const COMPILER_ROOT = path.join(REPO, 'wings', 'compiler');
export function readSeed(name: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) throw new Error(`bad seed name ${JSON.stringify(name)}`);
  return readFileSync(path.join(COMPILER_ROOT, 'examples', `${name}.folio`), 'utf8');
}

/** Steps 1–3 with the shipped fixture library (the pure code is in abstraction.ts). */
export const abstractPassOrders = (seed: string, source: string, alphabet: PassName[], fixtures: FixtureTable = loadFixtureLibrary(COMPILER_ROOT)): Abstraction =>
  abstract(seed, source, alphabet, fixtures);

export interface PassOrderRun { abstraction: Abstraction; wml: string; result: CheckResult; receipt: Receipt; verdict: 'NO_DIVERGENCE_IN_ANY_PASS_ORDER' | 'DIVERGENCE_FOUND' | 'INCOMPLETE'; shortestPassSequence: string[] | null }

/** The whole cross-feature: abstraction → WML → Witness check → receipt. `createdAt` pins the receipt for evidence. */
export function checkPassOrders(seed: string, alphabet: PassName[], opts: { createdAt?: string } = {}): PassOrderRun {
  const abstraction = abstractPassOrders(seed, readSeed(seed), alphabet);
  const wml = toWml(abstraction);
  const compiled = compileSource(wml);
  if (!compiled.ok) throw new Error(`generated WML does not compile: ${compiled.diagnostics.map((d) => d.message).join('; ')}`);
  const { result } = check(compiled.model!, { includeGraph: false });
  const inv = result.properties.find((p) => p.name === 'OptimizedMatchesReference');
  const receipt = buildReceipt(wml, result, {
    annotation: `bridge pass-orders ${BRIDGE_VERSION}: FOLIO seed ${seed}, alphabet ${alphabet.join(',')}, compiler ${abstraction.compilerVersion}`,
    createdAt: opts.createdAt,
  });
  // Trace action labels are `Optimizer.<pass>`; the pass name is what a compiler engineer needs.
  const shortestPassSequence = inv?.status === 'VIOLATED' && inv.trace ? inv.trace.steps.slice(1).map((s) => String(s.action ?? '?').replace(/^Optimizer\./, '')) : null;
  const verdict = !abstraction.complete || !result.complete ? 'INCOMPLETE' : inv?.status === 'VIOLATED' ? 'DIVERGENCE_FOUND' : inv?.status === 'VERIFIED_BOUNDED' ? 'NO_DIVERGENCE_IN_ANY_PASS_ORDER' : 'INCOMPLETE';
  return { abstraction, wml, result, receipt, verdict, shortestPassSequence };
}

// CLI: node bridge/pass-orders.ts [seed ...] [--mutant] [--write <dir>]
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const mutant = args.includes('--mutant');
  const wi = args.indexOf('--write');
  const outDir = wi >= 0 ? args[wi + 1] : null;
  const seeds = args.filter((a, i) => !a.startsWith('--') && (wi < 0 || i !== wi + 1));
  const { mkdirSync, writeFileSync } = await import('node:fs');
  let bad = 0;
  for (const seed of seeds.length ? seeds : ['13-optimizer-bench', 'fault-lab-commute']) {
    const r = checkPassOrders(seed, mutant ? MUTANT_ALPHABET : SAFE_ALPHABET, { createdAt: outDir ? '2026-11-13T00:00:00.000Z' : undefined });
    const counts = r.abstraction.states.reduce<Record<string, number>>((m, s) => ({ ...m, [s.label]: (m[s.label] ?? 0) + 1 }), {});
    console.log(`${r.verdict.padEnd(32)} ${seed} [${r.abstraction.alphabet.join(',')}] ${r.abstraction.states.length} IR modules ${JSON.stringify(counts)} · witness states ${r.result.stats.states}${r.shortestPassSequence ? ` · shortest: ${r.shortestPassSequence.join(' → ')}` : ''}`);
    if (r.verdict === 'INCOMPLETE') bad = 1;
    if (outDir) {
      const base = `${seed}.${mutant ? 'mutant' : 'safe'}`;
      mkdirSync(outDir, { recursive: true });
      writeFileSync(path.join(outDir, `${base}.witness`), r.wml);
      writeFileSync(path.join(outDir, `${base}.receipt.json`), JSON.stringify(r.receipt, null, 2) + '\n');
      writeFileSync(path.join(outDir, `${base}.abstraction.json`), JSON.stringify(r.abstraction, null, 2) + '\n');
    }
  }
  process.exit(bad);
}
