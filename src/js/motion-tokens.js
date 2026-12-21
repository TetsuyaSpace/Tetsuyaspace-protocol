// Motion tokens (JS side). CSS-side durations/easings live in styles/tokens.css.
export const MOTION = {
  reveal: { stiffness: 140, damping: 16, travel: 26, stagger: 70 },
  count: { first: { stiffness: 90, damping: 18 }, change: { stiffness: 160, damping: 24 } },
  tilt: { max: 7, follow: 0.14, perspective: 700 },
  magnet: { reach: 36, pull: 0.28, cap: 9 },
  glow: { follow: 0.16 },
  field: { densityDivisor: 16, min: 28, max: 72, mobileCap: 32, link: 112, pull: 150 },
  flow: { start: 0.82, span: 0.9 },
  intro: { budgetMs: 1600 },
  beam: { fps: 30, retrace: 90, steps: 36 },
};
