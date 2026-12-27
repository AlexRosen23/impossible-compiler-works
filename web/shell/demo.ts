// Static "Try it" demo (VITE_DEMO=1): both wings run in the browser with no server. Without the flag nothing changes.
export const DEMO = import.meta.env.VITE_DEMO === '1';
export const DEMO_NOTE = 'needs the full app (run it locally)';
// The hosted site (VITE_SITE=1, hosted/): the wings are rooms of compiler-works.alextrosen.dev, with its own front page.
export const SITE = import.meta.env.VITE_SITE === '1';
