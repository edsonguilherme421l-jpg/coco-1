---
name: Forest Explorer
colors:
  surface: '#fff9ef'
  surface-dim: '#dfd9d0'
  surface-bright: '#fff9ef'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f9f3e9'
  surface-container: '#f3ede3'
  surface-container-high: '#ede7de'
  surface-container-highest: '#e7e2d8'
  on-surface: '#1d1b16'
  on-surface-variant: '#42493f'
  inverse-surface: '#32302a'
  inverse-on-surface: '#f6f0e6'
  outline: '#72796e'
  outline-variant: '#c1c9bb'
  surface-tint: '#386935'
  primary: '#366732'
  on-primary: '#ffffff'
  primary-container: '#4e8049'
  on-primary-container: '#f7fff0'
  inverse-primary: '#9ed494'
  secondary: '#7b5735'
  on-secondary: '#ffffff'
  secondary-container: '#ffcea3'
  on-secondary-container: '#7a5634'
  tertiary: '#8b4c11'
  on-tertiary: '#ffffff'
  tertiary-container: '#a96428'
  on-tertiary-container: '#fffbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#b9f1ae'
  primary-fixed-dim: '#9ed494'
  on-primary-fixed: '#002203'
  on-primary-fixed-variant: '#20511f'
  secondary-fixed: '#ffdcbf'
  secondary-fixed-dim: '#edbd94'
  on-secondary-fixed: '#2d1600'
  on-secondary-fixed-variant: '#604020'
  tertiary-fixed: '#ffdcc4'
  tertiary-fixed-dim: '#ffb780'
  on-tertiary-fixed: '#2f1400'
  on-tertiary-fixed-variant: '#6f3800'
  background: '#fff9ef'
  on-background: '#1d1b16'
  surface-variant: '#e7e2d8'
typography:
  headline-xl:
    fontFamily: Rubik
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
  headline-xl-mobile:
    fontFamily: Rubik
    fontSize: 30px
    fontWeight: '700'
    lineHeight: 36px
  headline-lg:
    fontFamily: Rubik
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
  headline-lg-mobile:
    fontFamily: Rubik
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
  headline-md:
    fontFamily: Rubik
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-sm:
    fontFamily: Rubik
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  title-md:
    fontFamily: Rubik
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  title-sm:
    fontFamily: Rubik
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 22px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
  label-md:
    fontFamily: Rubik
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 18px
  label-sm:
    fontFamily: Rubik
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system translates the intimate, nostalgic charm of wholesome rural simulators and narrative pixel-art exploration games into a crisp, accessible, and responsive visual interface. Rooted in organic woodland metaphors, the aesthetic marries cozy natural craftsmanship with contemporary mobile and desktop ergonomics.

### Persona & Spirit
- **Atmosphere:** Warm, curious, unhurried, and comforting. The UI feels like an illustrated naturalist's field journal found in a sunlit mossy grove.
- **Audience:** Indie game enthusiasts, cozy gamer communities, and casual nature-curious players looking for immediate readability without cold corporate sterility.
- **Style Synthesis:** Modern-organic tactile. It uses fluid digital layouts anchored by warm parchment surfaces, wooden framework dividers, botanical accents, and rounded, friendly geometries that evoke pixel-edge friendliness without impeding digital clarity.

## Colors

The color system is organized around organic forest floor palettes, wood craft tones, sunlit ambers, and warm manuscript neutrals to maintain high contrast and soothing visual harmony.

### Roles & Harmonies
- **Primary (`#5B8E55` - Foliage Leaf):** Interactive affirmations, active inventory slots, discovery highlights, and primary CTA buttons. Its deep companion `#23422E` provides rich structural weight for headers and active states.
- **Secondary (`#7C5836` - Bark & Timber):** Framing borders, structural panel trims, wooden card strokes, and grounding iconography. Deeper tone `#4A3321` serves as high-contrast body text for maximum clarity.
- **Tertiary (`#F4A261` - Sunlight Amber):** Energy, notifications, rare curios, field notes badges, and interactive reward markers. A deeper accent `#E76F51` acts as warning or urgent stamina indicators.
- **Neutral Surface (`#FBF5EB` - Sunlit Parchment):** Canvas backgrounds, journal entries, and modal card interiors. Layered with `#EDE3CF` for secondary card tiers, nested inventory containers, and tab bars.

## Typography

The type system blends friendly, geometric personality with clean reading cadence:

- **Headlines & Labels (Rubik):** Selected for its rounded corners, sturdy baseline, and subtly chunky proportion. At bold weights, Rubik channels retro title screens and tactile game banners while retaining high geometric crispness.
- **Narrative & Body (Plus Jakarta Sans):** Provides an open, airy, modern humanist reading experience. It prevents fatigue across long lore notes, diary entries, inventory item descriptions, and quest summaries.
- **Rules & Rhythm:** Maintain a minimum 1.4x line-height ratio across all dialogue boxes to accommodate relaxed reading. Do not use full capitalization on long text blocks; restrict uppercase treatments to short badge badges and system buttons.

## Layout & Spacing

The spatial model relies on a fluid grid bounded by structured safe margins to simulate organized journal logs and inventory pouches.

### Rhythm & Breakpoints
- **Mobile (< 768px):** 4-column layout, `gutter: 0.75rem`, `margin: 1rem`. Overlays and HUD panels pin to horizontal screen anchors with minimum 44px tap targets.
- **Tablet (768px – 1024px):** 8-column layout, `gutter: 1rem`, `margin: 1.5rem`. Split-view layouts split field notes (left 5 columns) and equipment/item racks (right 3 columns).
- **Desktop (> 1024px):** 12-column layout maxing out at a centered 1200px parchment board, `gutter: 1.5rem`, `margin: 2rem`. HUD modules float cleanly in corner viewports with fluid inset margins.
- **Component Padding:** Standard containers employ `space-md` for internal offsets, stepping down to `space-xs` and `space-sm` for compact HUD chips, stat meters, and mini inventory slots.

## Elevation & Depth

Visual hierarchy uses physical material stacking rather than cold digital drop shadows:

- **Low Tier (Ground / Base Canvas):** Deep earthy tint `#EDE3CF` layered atop outer woodland framing. No shadows; separation is defined by 2px solid timber borders (`#B08968` or `#7C5836`).
- **Mid Tier (Cards, Modals & Journal Pages):** Warm parchment panels (`#FBF5EB`) raised with a grounded offset shadow: `0 4px 0 0 #B08968`, creating an extruded wooden-block / physical-paper weight.
- **High Tier (Tooltips, Active Dialogue, Floating Badges):** Offset shadow of `0 6px 0 0 #4A3321` combined with a soft atmospheric halo (`0 12px 24px rgba(35, 66, 46, 0.15)`), signaling immediate focus above the game map.
- **Depressed / Active Tier:** Buttons and active interactive items translate downward by `2px` or `4px`, collapsing the bottom timber shadow to communicate physical actuation.

## Shapes

The design uses roundedness level `2` (`0.5rem` / 8px default radius, with `1rem` on major cards and `1.5rem` on prominent narrative plaques).

- **Organic Softness:** The rounded geometry avoids clinical 90-degree corners, echoing smoothed river stones, woodcuts, and stylized natural icons.
- **Border Integration:** All cards, inventory slots, and HUD indicators pair roundedness with a defined 2px border outline in `#7C5836` or `#B08968`, reinforcing tactile game components.
- **Pill Accents:** Reserved strictly for ephemeral status tags, time-of-day indicators, and collection badges (`rounded-full`).

## Components

### Buttons
- **Primary (Action):** Background `#5B8E55`, text `#FBF5EB`, 2px solid `#23422E`, shadow `0 4px 0 0 #23422E`. Hover: background `#8EB868`. Pressed: translates 4px down, shadow `0 0 0 0 #23422E`.
- **Secondary (Woodcraft):** Background `#EDE3CF`, text `#4A3321`, 2px solid `#7C5836`, shadow `0 4px 0 0 #7C5836`.

### Cards & Journal Logs
- **Base Style:** Parchment `#FBF5EB` surface with a 2px solid `#B08968` border and `0.75rem` internal padding. 
- **Header Decoration:** Subtle dashed internal dividers (`#EDE3CF`) reminiscent of stitch-bound explorer notebooks.

### Status Meters & Vitals Bars
- **Frame:** Solid pill track with `#EDE3CF` fill and 2px `#7C5836` outer stroke.
- **Fill Gauges:** Health / Energy uses primary `#5B8E55` (or warning `#E76F51`); Curiosity / Sunlight meters use vibrant `#F4A261`. Contains a glossy top highlight strip (15% white opacity).

### Chips & Curiosity Badges
- **Curio Tag:** Small pill container with `#FBF5EB` background, 1.5px `#7C5836` border, paired with an amber `#F4A261` icon glyph and `label-sm` font.

### Checkboxes & Radio Controls
- **Checkboxes:** 20x20px rounded squares (`rounded-sm`), 2px solid `#7C5836`, unchecked fill `#FBF5EB`. When checked, fills with `#5B8E55` showing a crisp leaf- or branch-like check icon in `#FBF5EB`.
- **Radio Buttons:** Circular equivalents with an inner `#5B8E55` disc when selected.

### Input Fields & Search Bars
- **Surface:** Parchment field `#EDE3CF` inset with 2px solid `#B08968`. Focused state brightens to `#FBF5EB` with a `#5B8E55` outline and inset shadow `inset 0 2px 4px rgba(74, 51, 33, 0.1)`.

### Inventory Grid Slot
- **Dimensions:** 48x48px or 64x64px squares with 8px radius, recessed inner shadow, `#EDE3CF` background, and 2px `#7C5836` frame. Active selection displays an animated pulsating border in amber `#F4A261`.