# PesoLens — UX redesign plan (2026-12-17)

Status: **approved and built on the branch, uncommitted.** Q4 (merchant to category in Quick Add) turned out to be shipped already, so slice 4 was dropped; see PROGRESS.md. Branch `design/ux-redesign` (from `main` at `99c02ff`), no commits.
Brief from the owner: "Redesign based on the best standards for ultimate user experience."
Method: the `frontend-design` skill (plan, review against the brief, build, critique), applied to an
app people operate rather than a page people read, so UX standards outrank novelty.

## 1. Subject, audience, job (proposal, from PRODUCT.md)
- **Subject:** PesoLens, a free, private money organizer for ordinary Filipinos (GCash, Maya, banks, cash).
- **Audience:** non-accountants; on a phone in daylight (record a fare in a few taps) and at a desk
  (import statements, see where the month went).
- **Primary job:** "I finally understand where my money goes", in a glance, without jargon.

## 2. What is already good, and what the audit already fixed
Do not redo: bulk recategorize (H2), income chips (Q1), skip the mapping step (Q2), remembered import
source (Q3), 3-slide tour (Q5), backup nudge (H1), seven fixes from the UI assessment, one-line figures,
11-digit amounts, record reminder. **Only Q4 is left** (suggest a category from the merchant name in
Quick Add; `suggestCategory` exists and Quick Add does not call it).

## 3. Honest critique (what is generic today)
Judged against the skill's list of defaults and against UX standards.
1. **The SaaS-card kit.** Every container is the same 16px card with the same whisper shadow. Hierarchy
   comes from nesting, so the Dashboard is eight equal boxes and nothing says "start here".
2. **Money is typeset like text.** `₱19,147.00` is one size and weight. The peso sign and the centavos
   carry as much weight as the pesos, so columns and cards are slower to scan than they need to be.
3. **No "answer first".** The page title says "Dashboard"; the answer ("you kept 57% of what came in")
   sits in a small caption under the figure.
4. **Dense, equal-weight lower dashboard.** Categories, chart, recent activity and insights all use
   the same card, so none leads.
Not generic, keep: one family, tabular numerals, one teal accent, status colours only for status,
AA contrast, 44px touch targets, visible focus, plain labels.

## 4. Design plan
**Color (unchanged, owner-confirmed):** Ledger Navy `#0f2b46`, Lens Teal `#16a394`, Page `#f4f6f9`,
Surface `#ffffff`, Ink `#1a2633`; status Paid Green / Due Orange / Stop Red. Dark pairs unchanged.
No new colour token is planned.

**Type (system fonts, unchanged):** the six-step scale stays. New: the **Peso Figure**. The peso sign
and the centavos are set lighter and at 0.6em of the figure, in the muted colour; the pesos keep full
weight. `₱19,147` big, `.00` small. Applied through `Figure`, the Dashboard strip, stat cards and the
right-aligned amount columns, so decimals still line up.

**Layout: three tiers instead of one card.**
```
 Tier 1  HERO      one per page: the answer. Raised card, 20px radius, the only larger shadow.
 Tier 2  CARD      working surfaces: forms, charts, lists the user acts on. 16px, hairline, whisper.
 Tier 3  FLAT      supporting lists (recent activity, insights): on the page, hairline rules, no box.

 Dashboard (desktop)
 +--------------------------------------------------------------+
 | Net this month   +₱19,147 .00        Kept 57% of money in    |  Tier 1
 | In ₱33,500 | Out ₱14,353 (▼70%) | Available ₱208,635 | Net … |
 +------------------------------+-------------------------------+
 | Where your money went (card) | Money in vs out (card)        |  Tier 2
 +------------------------------+-------------------------------+
 Recent activity                  Helpful insights                    Tier 3, flat
 ----------------------------     --------------------------
```
Alignment: left-aligned text, right-aligned numbers.

**Principles:** the money figure is the one memorable element on each screen; everything else is quiet.
Boldness is spent once, on the figure. No motion beyond what the person triggers; reduced motion kept.

**Self-review against the brief:** a cream/serif look, an acid accent, hairline-and-zero-radius
"broadsheet" layout and chopping content into identical cards are all rejected. The three-tier layout and
the Peso Figure come from the subject (pesos, centavos, a ledger you read down), not from a template.

## 5. Build order (each slice: failing test first, `npm run verify`, screenshots at 375/1280, light and dark)
1. **Peso Figure.** Pure `splitPeso()` in `money.js` + tests (sign, negatives, big amounts, 0 decimals);
   `Figure` renders the parts; amount columns keep alignment.
2. **Three tiers.** `.card.hero` and `.flat` in `global.css`; Dashboard and Reports use them; Tier 3 lists
   lose their box. Phone keeps one hero per tab.
3. **Answer-first headline** on the Dashboard: one plain sentence from existing numbers, no new maths.
4. **Q4:** merchant → category suggestion in Quick Add (pure helper + test).
5. **Phone pass:** thumb-zone check of Add, Today and Send; primary action at 48px where it is the one job.
6. **Quality floor:** contrast check in both themes (`contrast.mjs`), 44px targets, focus, reduced motion.
7. Update `DESIGN.md` (below) and `PROGRESS.md`.

## 6. Rules in DESIGN.md that change
- **Add** "The Three Tiers Rule" (one hero per page; cards for working surfaces; supporting lists flat).
- **Add** "The Peso Figure Rule" (peso sign and centavos recede; pesos lead).
- **Type-scale guard:** `typeScale.test.js` allows one sized-to-fit form today. The Peso Figure needs a
  second documented exception: `0.6em` for the sign and centavos. This is a conflict with the current rule.
- **Unchanged:** North Star "The Trusted Pocket", One Voice, Status-Only, System-Fonts-Only, Whisper
  Shadow (the hero is the one larger shadow, still described as "felt, not seen"), Role-Token Rule.

## 7. Not doing (needs an explicit yes)
- A distinct typeface. The skill asks for one; a file served by the app would pass the CSP and work
  offline, but it breaks the System-Fonts-Only Rule the owner confirmed.
- A second accent colour, gradients, confetti, streaks (anti-reference: flashy fintech).
- Committing, pushing or deploying. Nothing leaves the branch without a request.

## 8. Risks and what stays unverified
- Splitting a figure into spans must still read as one amount to a screen reader and copy cleanly; verify.
- Nothing has been run on a physical phone. Screenshots are the in-app browser at 375px and 1280px.
