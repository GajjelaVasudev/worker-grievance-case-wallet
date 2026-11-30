---
name: Lilac Meadow
colors:
  surface: '#faf9fd'
  surface-dim: '#dad9dd'
  surface-bright: '#faf9fd'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f4f3f7'
  surface-container: '#eeedf1'
  surface-container-high: '#e8e8ec'
  surface-container-highest: '#e3e2e6'
  on-surface: '#1a1c1e'
  on-surface-variant: '#46464c'
  inverse-surface: '#2f3033'
  inverse-on-surface: '#f1f0f4'
  outline: '#77767c'
  outline-variant: '#c7c5cc'
  surface-tint: '#5c5d6d'
  primary: '#080a17'
  on-primary: '#ffffff'
  primary-container: '#1f212e'
  on-primary-container: '#878898'
  inverse-primary: '#c5c5d7'
  secondary: '#6050af'
  on-secondary: '#ffffff'
  secondary-container: '#a898fd'
  on-secondary-container: '#3c2a89'
  tertiary: '#000f08'
  on-tertiary: '#ffffff'
  tertiary-container: '#00281a'
  on-tertiary-container: '#4e9778'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e1e1f3'
  primary-fixed-dim: '#c5c5d7'
  on-primary-fixed: '#191b28'
  on-primary-fixed-variant: '#444654'
  secondary-fixed: '#e6deff'
  secondary-fixed-dim: '#c9beff'
  on-secondary-fixed: '#1b0062'
  on-secondary-fixed-variant: '#483795'
  tertiary-fixed: '#a7f2ce'
  tertiary-fixed-dim: '#8cd6b3'
  on-tertiary-fixed: '#002115'
  on-tertiary-fixed-variant: '#005139'
  background: '#faf9fd'
  on-background: '#1a1c1e'
  surface-variant: '#e3e2e6'
typography:
  display:
    fontFamily: Plus Jakarta Sans
    fontSize: 56px
    fontWeight: '700'
    lineHeight: 68px
    letterSpacing: -0.02em
  display-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 30px
  title-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
  title-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
rounded:
  sm: 0.5rem
  DEFAULT: 1rem
  md: 1.5rem
  lg: 2rem
  xl: 3rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 2.5rem
  margin-mobile: 1.25rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system expresses a gentle, comforting, and reassuring presence through a soft, playful aesthetic. Designed for modern lifestyle, personal wellness, education, and mindful consumer platforms, the visual language balances lightweight modernism with friendly, human-centric organic curves. 

The style relies on generous whitespace bathed in airy, lilac-tinted light, grounding deep charcoal typography, and pillowy, tactile components. Interactions feel cushioned and welcoming, mitigating cognitive fatigue and evoking reassurance, clarity, and delight.

## Colors

The palette revolves around an ethereal lilac-tinted white base that creates a gentle, low-glare canvas.

- **Background Canvas (`#FAF9FD`) & Surface Neutral (`#F2EFF9`):** Establish an airy, calming environment without sterile pure whites.
- **Primary Ink (`#1F212E`):** A soft, warm charcoal that ensures high legibility without the harshness of pitch black.
- **Secondary Lavender (`#9D8DF1`) & Pastel Violet (`#C5BAF7`):** Act as primary interactive anchors, soft focus states, and warm focal highlights.
- **Tertiary Accents (`#8FD9B6` Powder Mint and `#F8B4C4` Powder Rose):** Deployed selectively for badges, gentle status updates, positive feedback, and playful graphic ornaments.

## Typography

The typographic hierarchy relies on **Plus Jakarta Sans** across all levels, taking advantage of its rounded geometric geometry and open apertures to reinforce an optimistic and friendly tone.

- Headlines utilize generous line heights and tight letter spacing to feel compact, bubbly, and confident.
- Body copy maintains open vertical rhythm to maximize readability across soft lilac backgrounds.
- Mobile scaling ensures large display types step down gracefully below 32px thresholds, preventing horizontal overflow while sustaining visual energy.

## Layout & Spacing

This design system uses a fluid 12-column grid on desktop screens (max-width `1280px`), adapting to an 8-column layout on tablet (`768px - 1024px`) and a 4-column layout on mobile (`< 768px`).

Layouts prioritize open space to reinforce an airy, uncluttered feel. Components receive generous inner padding to emulate pillowy soft cushions. Layout transitions between breakpoints must favor vertical stacking over crowded horizontal density.

## Elevation & Depth

Visual hierarchy is communicated primarily through **tonal layering** and **plush ambient diffusion**:

- **Layer 0 (Base Canvas):** `#FAF9FD`.
- **Layer 1 (Card & Section Surfaces):** Pure `#FFFFFF` or `#F2EFF9`, defined by subtle borders (`rgba(157, 141, 241, 0.12)`) rather than heavy edges.
- **Layer 2 (Floating & Interactive Surfaces):** Uses ultra-soft, low-opacity ambient shadows tinted in lavender (`0 10px 30px -10px rgba(157, 141, 241, 0.18)`), creating a weightless hover effect.
- **Layer 3 (Modals & Overlays):** Tinted backdrop blurs (`backdrop-filter: blur(12px)`) combined with a soft lavender-tinted overlay veil (`rgba(31, 33, 46, 0.25)`).

## Shapes

The shape system adopts a **pill-shaped (`3`)** standard:
- Primary interactive elements (buttons, inputs, badge tags, search bars) utilize fully circular or pill caps (`border-radius: 9999px` or `2rem+`).
- Content containers, panels, and cards adopt large, pillowy rounded corners (`1.5rem` to `2rem`) to eliminate harsh angles and communicate comfort.

## Components

- **Buttons:**
  - *Primary:* Pill-shaped, `#1F212E` background with `#FAF9FD` text; on hover, shifts gently upward with a cushioned shadow.
  - *Secondary / Tinted:* Pill-shaped, `#F2EFF9` background with `#9D8DF1` text, elevating on interaction.
  - *Accent:* Muted powder rose (`#F8B4C4`) or lavender (`#9D8DF1`) for friendly calls-to-action.
- **Chips & Tags:**
  - Fully rounded pills with generous horizontal padding (`0.75rem`), styled with pastel violet tint or powder mint borders and playful micro-indicators.
- **Input Fields:**
  - Pill-shaped field containers with a background of `#FFFFFF`, bordered by translucent lavender (`#C5BAF7`), expanding into a glowing, diffused lavender focus ring with no sharp corners.
- **Cards:**
  - Cloud-like panels finished in pure white or soft lilac tint (`#F2EFF9`), generous internal padding (`space-xl`), `rounded-xl` corners, and ambient lavender-tinted drop shadows.
- **Checkboxes & Radios:**
  - Radios remain circular pills; checkboxes feature super-rounded square geometry (`radius: 8px`). Active states fill with `#9D8DF1` housing a soft white check icon.
- **Avatars & Floating Badges:**
  - Circular or smooth squircle avatars complemented by organic pill status chips that nestle along edges to convey warmth and accessibility.