// Luma OS H26.12.5 — Cursor spotlight halo removed for clean, distraction-free UI across Settings & Windows.

export function startFluentReveal(_enabled: boolean): () => void {
  const root = document.documentElement;
  root.setAttribute('data-fluent-reveal', 'off');
  return () => {};
}
