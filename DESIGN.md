---
name: PesoLens
description: A calm, private pocket for your pesos: deep navy and one teal, soft cards, light and dark.
colors:
  lens-teal: "#16a394"
  lens-teal-deep: "#0b766b"
  lens-teal-bright: "#2bb3a3"
  ledger-navy: "#0f2b46"
  ledger-navy-mid: "#143a5e"
  ledger-navy-light: "#1d4e7a"
  on-teal: "#042b27"
  page: "#f4f6f9"
  surface: "#ffffff"
  surface-sunken: "#eceff4"
  hairline: "#e5eaf0"
  hairline-strong: "#d3dce6"
  ink: "#1a2633"
  ink-soft: "#43556a"
  ink-faint: "#748899"
  muted: "#566a7f"
  teal-wash: "#e3f4f1"
  navy-wash: "#e6edf5"
  paid-green: "#0f7a4e"
  paid-green-wash: "#e5f4ec"
  due-orange: "#b23f0a"
  due-orange-wash: "#fcebdd"
  stop-red: "#b3261e"
  stop-red-wash: "#fbe7e6"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "10px"
  md: "16px"
  lg: "20px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "18px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.lens-teal}"
    textColor: "{colors.on-teal}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.lens-teal-deep}"
    textColor: "{colors.surface}"
  button-default:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
  chip-active:
    backgroundColor: "{colors.ledger-navy-mid}"
    textColor: "{colors.surface}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "18px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  badge:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.pill}"
    padding: "3px 9px"
---

# Design System: PesoLens

## Overview

**Creative North Star: "The Trusted Pocket"**

PesoLens should feel like a pocket you never worry about: close, private, and calm. Deep navy
sets the tone, a single teal marks what you can act on, and everything else steps back into
soft neutrals. Cards sit gently on the page, numbers are large and steady, and nothing asks
for attention it hasn't earned. The reassurance the product makes in words ("Your data stays
on this device") is carried by restraint in the look.

Density is moderate and task-first. The same system serves a phone in daylight and a desktop
at a desk, and it works equally in light and dark. Money figures are the loudest thing on any
screen; chrome is quiet. The system relies on system fonts only (the app's content security
policy forbids external fonts and CDNs, so this is a hard constraint, not a taste).

Confirmed visual anti-reference: **flashy fintech**. No neon gradients, hype, or gamified
streaks and confetti.

**Key Characteristics:**
- One accent (teal) on a navy-and-neutral base; status colors only for status.
- Three tiers: one hero per page (20px, the larger shadow), 16px cards with hairline borders and faint shadows for working surfaces, and supporting lists flat on the page.
- Large, tabular, tightly tracked numerals for money, with the peso sign and centavos stepping back; small muted labels above them.
- Light and dark from one set of role-based tokens, never hard-coded colors.
- Plain Filipino-friendly labels; icons (Lucide) support text and never replace it.

## Colors

A navy-and-teal palette with calm cool neutrals. Every color is used through a role token so
the same markup renders correctly in light and dark; the values below are the light theme.

### Primary
- **Lens Teal** (#16a394): the single action color. Primary buttons, the active sidebar item,
  focus and selection tint, and the first chart series. Used sparingly so it still reads as
  "this is the thing to press".
- **Lens Teal Deep** (#0b766b): teal as text and on hover. Link-like accent text on light
  surfaces, and the hover fill of the primary button. In dark it brightens (see below) to keep
  contrast.
- **Lens Teal Bright** (#2bb3a3): focus ring and input focus border.

### Secondary
- **Ledger Navy** (#0f2b46): the brand's ground. Headings in light, the sidebar and top bar,
  toasts. **Ledger Navy Mid** (#143a5e) fills selected chips and the navy button;
  **Ledger Navy Light** (#1d4e7a) is links, info text and the second chart series.

### Neutral
- **Page** (#f4f6f9) behind everything; **Surface** (#ffffff) for cards and fields;
  **Surface Sunken** (#eceff4) for default buttons, badges and quiet wells.
- **Hairline** (#e5eaf0) and **Hairline Strong** (#d3dce6) for borders and dividers.
- **Ink** (#1a2633) for body text, **Ink Soft** (#43556a) for labels, **Muted** (#566a7f) for
  secondary text, **Ink Faint** (#748899) for placeholders.
- **Teal Wash** (#e3f4f1) and **Navy Wash** (#e6edf5) for tinted badges and info areas.

### Status
- **Paid Green** (#0f7a4e) on **Paid Green Wash** (#e5f4ec): paid, money in, positive net.
- **Due Orange** (#b23f0a) on **Due Orange Wash** (#fcebdd): due soon, needs review, warnings.
- **Stop Red** (#b3261e) on **Stop Red Wash** (#fbe7e6): overdue, money out emphasis, delete.

### Dark theme
Dark is a first-class theme, not an inversion. The page is a deep blue-black (#0e1520) with
surfaces stepping lighter (#151e2b, #1c2736); text is a soft off-white (#e3eaf2); teal text
brightens to #47c9ba and links to #82b8e8; shadows deepen. Theme follows the device unless the
user chooses Light or Dark in Settings, and that choice is remembered on the device only.

### Named Rules
**The One Voice Rule.** Teal is the only decorative accent. If a second thing on a screen is
teal-filled, one of them is wrong.

**The Role-Token Rule.** Colors come from the role variables (`--surface`, `--ink`, `--line`…),
never raw hex in components, so light and dark both work. A new token needs a plain light value
and a `light-dark()` pair.

**The Status-Only Rule.** Green, orange and red mean paid, due and stop. They are never used
for decoration or to fill space.

## Typography

**Display, Headline, Body and Label font:** the system UI stack (San Francisco on Apple
devices, Segoe UI on Windows, Roboto on Android) with Helvetica Neue and Arial as fallbacks.
One family throughout; hierarchy comes from size, weight and tracking.

**Character:** neutral, native and legible on cheap screens. Numerals use lining, tabular
figures so columns of pesos line up.

### Hierarchy
Six sizes and no others: **12 · 14 · 16 · 20 · 26 · 34px**. Each is a named token
(`--fs-caption`, `--fs-ui`, `--fs-body`, `--fs-value`, `--fs-headline`, `--fs-display`) in
`global.css`; pages and components never set a size of their own, and `typeScale.test.js` fails
the build if one does. Four weights only: 400, 500, 600, 700.
- **Display** (700, 34px, 1.1, -0.03em): the lead net figure in the dashboard summary strip, the
  figure in a stat hero (the phone's Today), and the big Quick Add amount field on the phone.
- **Headline** (600, 26px desktop / 20px phone, -0.01em): page titles.
- **Value** (700, 20px, -0.02em, tabular): stat and summary figures, modal titles.
- **Title / UI** (600, 14px): card titles, buttons, chips, table cells, nav items, banners.
- **Body** (400, 16px, 1.5): running text and every form field (16px also stops iOS Safari
  zooming the page when a field is tapped). Keep lines under about 70ch.
- **Caption** (500–600, 12px): small muted labels above figures, hints, table heads, badges, tab
  labels and chart ticks. Nothing in the app is smaller than 12px.

### Named Rules
**The Numbers-First Rule.** Money is the largest, heaviest text on a card; its label is small
and muted, never the other way round.

**The One-Line Figure Rule.** A figure in the Dashboard summary strip never wraps. When the amount is too long for its box it shrinks to fit, capped at its usual step of the scale. It is the only size outside the scale.

**The Peso Figure Rule.** In a figure the pesos lead; the peso sign and the centavos are set at 0.6em,
in the medium weight and (for a neutral figure) the muted colour, so ₱19,147.00 reads as "19,147". It is
drawn by `Peso` in `ui.jsx` from `splitPeso`, and the text in the page is still exactly what `formatPeso`
gives. In a table or list (`.amt`) the text is already small, so the sign and centavos recede by weight and
colour only, never by size. A figure longer than 13 characters has already shrunk to fit and is shown whole,
so nothing falls under 12px. `0.6em` is the second exception to the type scale; `typeScale.test.js` allows
it for `.cur, .cents` and nowhere else.

**The System-Fonts-Only Rule.** No web fonts. The privacy policy and offline use both depend
on the app loading nothing external.

## Layout

A fixed 248px navy sidebar on desktop with a centered content column capped at 1120px
(28px padding). Under 860px the sidebar becomes a navy top bar plus a 64px bottom tab bar
(respecting safe areas), and content padding drops to 16px. Card grids run four, then two,
then one column at 980px and 600px. Spacing rhythm is small and even: 6, 10, 14, 18, 28.

Phone mode is a different shell, not a squeezed desktop: five bottom tabs (Add, Scan, Today,
Send, Settings) and large, thumb-sized controls. Desktop and phone share tokens and components.

## Elevation & Depth

Hybrid and quiet. Cards have a 1px hairline border plus a faint two-layer shadow
(`0 1px 2px` and `0 2px 8px` of an ink tint at about 7% in light, 45% black in dark) so they
lift just enough to read as surfaces. Modals and floating panels use the larger
`0 1px 2px, 0 10px 28px` shadow. Everything else is flat; depth otherwise comes from tonal
steps between page, surface and sunken wells.

### Named Rules
**The Three Tiers Rule.** One hero per page: the answer (the Dashboard summary, the phone's Today
total). It has the 20px radius and the larger shadow and is the only element that does. Working
surfaces (forms, charts, lists the person acts on) are 16px cards. Supporting lists (Recent activity,
Helpful insights, the phone's By category and Entries) are `Card flat`: on the page, no fill, border or
shadow, with one rule under the title. If a page has two heroes, one is a card.

**The Whisper Shadow Rule.** A shadow should be felt, not seen. If you can describe the shadow,
it's too strong.

## Shapes

Soft but not bubbly: 20px on the one hero, 16px on cards, 10px on buttons, fields, banners and nav items, and full
pills for chips and badges. Borders are 1px hairlines; focus is a 2px teal outline. Icons are
Lucide line icons at consistent sizes, inline with labels.

## Components

### Buttons
Calm and confident, never loud.
- **Shape:** 10px radius, 14px / 600 text, one height for every button (40px; 44px on touch
  screens); a small size at 32px (40px on touch screens).
- **Primary:** Lens Teal fill with deep green-black text (#042b27). Hover darkens to Lens Teal
  Deep with white text. One per view where possible.
- **Default:** Surface Sunken fill, Ink text; hover steps to Hairline.
- **Navy:** Ledger Navy Mid fill, white text, for strong secondary actions.
- **Ghost:** transparent with a Hairline Strong border; hover fills Surface Sunken.
- **Danger:** Stop Red Wash fill with Stop Red text.
- Disabled is half opacity with a not-allowed cursor. Transition is 0.12s on color only.

### Chips
Pill-shaped choosers (categories, amounts, device and range filters). Unselected: Surface fill,
Hairline Strong border. Selected: Ledger Navy Mid fill, white text. Always paired with
`aria-pressed`. 14px text, 32px tall (40px on touch screens). On the phone they wrap into a grid
of generous touch targets.

### Cards / Containers
- **Corner Style:** 16px. **Background:** Surface. **Border:** 1px Hairline.
- **Shadow:** the whisper shadow. **Padding:** 18px, or 22px for large cards.
- Card titles are 14px / 600 in the heading color. The dashboard summary is one wide card made
  of cells divided by 1px hairlines, with the net figure leading.

### Inputs / Fields
- **Style:** Field background (white in light, a darker well in dark), 1px Hairline Strong
  border, 10px radius, 16px text, same height as a button (40px; 44px on touch screens).
- **Focus:** 2px Lens Teal Bright outline pulled inward and a teal border.
- Labels sit above at 14px / 600 in Ink Soft; hints below at 12px in Muted. Placeholder is Ink
  Faint. The phone's amount field is centered at 34px / 700.

### Badges and banners
- **Badges:** pill, 12px / 600; tones are neutral, teal, navy, good, warn.
- **Banners:** 10px radius, 14px padding, icon at the start. Info (Navy-tint), sample (teal),
  warn (Due Orange Wash). The backup reminder is a warn banner with actions inline.

### Navigation
- **Sidebar (desktop):** Ledger Navy ground, 14px items at 11px × 12px padding with 10px radius;
  hover is a faint white wash; the active item is a solid Lens Teal pill with dark text.
- **Bottom bar (phone):** Surface with a hairline top border; icon over a 12px label; the
  active tab turns accent-teal.

### Summary strip (signature)
The dashboard's hero: a five-cell strip, net on the left at 34px with one plain sentence under it
(`monthVerdict`: "You kept 57% of what came in."), then money in, money out, available balance and
net position at 20px, separated by hairlines. On a phone it stacks to two columns with
the net and the last cell spanning the row.

## Do's and Don'ts

### Do:
- **Do** use the role tokens (`var(--surface)`, `var(--ink)`, `var(--line)`) so both themes work.
- **Do** give each page one hero and let supporting lists sit flat; a page of equal boxes has no answer.
- **Do** draw a peso amount through `Peso` / `Figure` (or an `.amt` cell with `Peso` inside), never as bare `formatPeso` text in a figure or amount column.
- **Do** keep teal for the one main action and the active nav item; use status colors only for
  paid, due and stop.
- **Do** set money in tabular lining numerals, largest and boldest on its card.
- **Do** give every control a visible 2px focus outline, keep phone touch targets generous, and
  hold WCAG AA contrast in both themes (owner requirement).
- **Do** use plain Filipino-friendly labels (Money In, Money Out) with an icon as support.
- **Do** keep charts on the palette hexes from `useChartPalette()` and called above any early return.

### Don't:
- **Don't** go flashy fintech: no neon gradients, hype, confetti or gamified streaks. (Confirmed
  by the owner.)
- **Don't** hard-code a hex in a component, or load a web font, CDN asset or icon font.
- **Don't** use a second accent color or fill two elements with teal on one screen.
- **Don't** let a shadow become visible as a shadow.
- **Don't** use red, green or orange for decoration; they mean stop, paid and due.
- **Don't** use accounting jargon (debit, credit) in the interface.
