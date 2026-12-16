// chartStyle.js — text sizes and the tooltip look shared by every chart, so the
// charts follow the same type scale as the rest of the app (see --fs-* in
// global.css). Charts draw into SVG, which can't read CSS variables for sizes,
// so the two values live here instead.

/** Axis ticks and legends: the "caption" step (12px). */
export const CHART_TEXT = 12

/** Tooltips: the "ui" step (14px). */
export const TIP_TEXT = 14

export const tipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 10,
  boxShadow: 'var(--shadow-sm)',
  color: 'var(--ink)',
  fontSize: TIP_TEXT,
}
