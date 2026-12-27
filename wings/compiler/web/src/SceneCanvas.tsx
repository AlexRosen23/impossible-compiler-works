// Renders a validated scene command buffer onto a canvas. Text is drawn with fillText: FOLIO strings never
// reach the DOM as markup. A hidden table gives screen readers the same content.
import { useEffect, useRef } from 'react';
import { DEFAULT_LIMITS, type DrawCmd, type SceneOutput, validateScene } from '../../core/index.ts';
import { drawFrame } from './drawFrame.ts';

export function SceneCanvas({ scene, cmds, label, maxCss = 1600 }: { scene: SceneOutput | null; cmds: DrawCmd[] | null; label?: string; maxCss?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const problems = scene ? validateScene({ ...scene, frames: [{ index: 0, time: 0, cmds: cmds ?? [] }] }, DEFAULT_LIMITS) : [];
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !scene || !cmds || problems.length) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.min(scene.width, maxCss), s = (w / scene.width) * dpr;
    cv.width = Math.round(scene.width * s); cv.height = Math.round(scene.height * s);
    cv.style.aspectRatio = `${scene.width} / ${scene.height}`;
    cv.style.width = `${w}px`;
    drawFrame(cv.getContext('2d')!, scene, cmds, s);
  });
  if (!scene) return <div className="empty">No scene yet: compile a program.</div>;
  if (problems.length) return <div className="empty">Scene rejected by the renderer's validator: {problems.slice(0, 3).join('; ')}</div>;
  const counts = (cmds ?? []).reduce<Record<string, number>>((m, c) => ((m[c.k] = (m[c.k] ?? 0) + 1), m), {});
  const summary = Object.entries(counts).map(([k, n]) => `${n} ${k}${n === 1 ? '' : 's'}`).join(', ') || 'nothing drawn';
  return (
    <>
      <canvas ref={ref} role="img" aria-label={`${label ?? scene.title}: ${summary}`} />
      <div className="sr-only"><table><caption>Shapes drawn</caption><tbody>{(cmds ?? []).slice(0, 200).map((c, i) => <tr key={i}><td>{c.k}</td><td>{JSON.stringify(c.a)}</td></tr>)}</tbody></table></div>
    </>
  );
}
