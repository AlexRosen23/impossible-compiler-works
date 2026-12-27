import { draw, searchOrders } from './engine.ts';
import type { PassName } from '../../wings/compiler/core/index.ts';

export type Ask = { kind: 'draw'; source: string; passes: PassName[] } | { kind: 'search'; source: string; crooked: boolean };
self.onmessage = (e: MessageEvent<Ask>) => {
  const ask = e.data;
  self.postMessage(ask.kind === 'draw' ? draw(ask.source, ask.passes) : searchOrders(ask.source, ask.crooked));
};
