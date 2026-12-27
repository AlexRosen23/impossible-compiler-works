// What the hosted page computes, with the lab's own compiler, checker and pass-order search. No DOM here: the page runs it
// in a worker and the tests run it in Node.
import { compile, interpret, runVM, sceneHash, type PassName, type SceneOutput } from '../../wings/compiler/core/index.ts';
import { MUTANT_ALPHABET, SAFE_ALPHABET, abstractPassOrders, toWml } from '../../bridge/abstraction.ts';
import { compileSource } from '../../src/core/model/compile.ts';
import { check } from '../../src/core/engine/check.ts';

export interface Station { name: string; made: string }
export type Drawn =
  | { ok: true; stations: Station[]; picture: SceneOutput; expected: SceneOutput; agree: boolean }
  | { ok: false; line: number; message: string };
export type Searched =
  | { ok: true; programs: number; wrong: number; shortest: PassName[] | null; complete: boolean }
  | { ok: false; line: number; message: string };
export interface Race { states: Record<string, unknown>[]; edges: { from: number; to: number; action: string }[]; shortest: string[] | null; bad: number[] }

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function draw(source: string, passes: PassName[]): Drawn {
  const c = compile(source, { passes, fixtures: {} });
  if (!c.ok || !c.program || !c.check || !c.bytecode) {
    const d = c.diagnostics.find((x) => x.severity === 'error') ?? c.diagnostics[0];
    return { ok: false, line: d?.span.line ?? 1, message: d ? d.message : 'This program does not compile.' };
  }
  const vm = runVM(c.bytecode, c.data, c.limits), ref = interpret(c.program, c.check, c.data, c.limits);
  const fault = vm.fault ?? ref.fault;
  if (fault) return { ok: false, line: fault.span?.line ?? 1, message: fault.message };
  const before = c.passReports[0]?.before, after = c.passReports.at(-1)?.after;
  return {
    ok: true, picture: vm.scene, expected: ref.scene, agree: sceneHash(vm.scene) === sceneHash(ref.scene),
    stations: [
      { name: 'Read', made: count(c.tokens.length, 'word') },
      { name: 'Check', made: 'types match' },
      { name: 'Lower', made: count(c.ir!.functions.reduce((n, f) => n + f.blocks.length, 0), 'block') },
      { name: 'Improve', made: before === undefined || after === undefined ? 'skipped' : `${before} to ${after} steps` },
      { name: 'Emit', made: count(c.bytecode.functions.reduce((n, f) => n + f.spans.length, 0), 'instruction') },
      { name: 'Run', made: count(vm.stats.draws, 'shape') },
    ],
  };
}

/** Every order and repetition of the passes, searched by the model checker for the shortest one that changes the picture. */
export function searchOrders(source: string, crooked: boolean): Searched {
  const first = draw(source, []);
  if (!first.ok) return first;
  const graph = abstractPassOrders('page', source, crooked ? MUTANT_ALPHABET : SAFE_ALPHABET, {});
  const model = compileSource(toWml(graph));
  if (!model.ok) return { ok: false, line: 1, message: 'This program is too large to check here.' };
  const { result } = check(model.model!);
  const found = result.properties.find((p) => p.name === 'OptimizedMatchesReference');
  return {
    ok: true, programs: graph.states.length, wrong: graph.states.filter((s) => s.label !== 'agree').length, complete: graph.complete && result.complete,
    shortest: found?.status === 'VIOLATED' && found.trace ? found.trace.steps.slice(1).map((s) => String(s.action).replace(/^Optimizer\./, '') as PassName) : null,
  };
}

/** Every state two threads can reach, so the page can let a visitor walk through them. */
export function race(source: string): Race {
  const model = compileSource(source).model!;
  const { result } = check(model, { includeGraph: true, graphLimit: 500 });
  const lost = result.properties.find((p) => p.name === 'NoLostUpdate');
  return {
    states: result.states!, edges: result.graph!.edges.map((e) => ({ from: e.from, to: e.to, action: result.model.actions[e.action].label })),
    shortest: lost?.trace ? lost.trace.steps.slice(1).map((s) => String(s.action)) : null,
    bad: result.graph!.nodes.filter((n) => n.viol?.includes('NoLostUpdate')).map((n) => n.id),
  };
}
