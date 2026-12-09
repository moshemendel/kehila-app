// ─── Kehila App — Unified Design System ─────────────────────────────────────
//
// Primary brand: royal blue (#2E6DB4) — authority, tradition, trust
// Accent:        ceremonial gold (#B8922A)  — Torah, holiness, heritage
// Each service module gets its own semantic color token so the whole app
// speaks a consistent visual language while every section stays distinct.

export const Colors = {
  // ── Brand primaries ─────────────────────────────────────────────────────
  primary:      '#2E6DB4',   // royal blue
  primaryLight: '#4A90D4',   // light royal blue (links, active chips)
  primaryDark:  '#1B4E8A',   // deep royal blue (gradient tops, avatar bg)

  // ── Gold accent ─────────────────────────────────────────────────────────
  gold:         '#B8922A',   // ceremonial gold (buttons, borders)
  // Darker pair for surfaces carrying white text. The bright section colours
  // read well as accents but not as backgrounds: white on gold measures 2.92:1,
  // under even the 3:1 allowed for large text, and the gemach brown lands at
  // 4.19:1 — fine for a bold title, short of the 4.5:1 body-text bar. These are
  // the same hues taken down in lightness until they clear 4.5:1.
  goldDeep:     '#907221',   // eruv header      — 4.55:1 on white
  gemach:       '#B06B3A',   // gemach accent
  gemachDeep:   '#A56537',   // gemach header    — 4.65:1 on white
  goldBright:   '#F0C84C',   // bright gold (star favorites, highlights)
  goldMuted:    '#C9A84C',   // muted warm gold (zmanim screen values)

  // ── Module semantic colors ───────────────────────────────────────────────
  kosher:    '#1B6B47',   // forest green  — kashrut / businesses
  mikveh:    '#0B6B87',   // water teal    — mikveh
  events:    '#5B3594',   // deep purple   — events / community / shiurim
  shacharit: '#C2600A',   // amber morning — shacharit prayer
  mincha:    '#2E6DB4',   // = primary     — mincha prayer
  maariv:    '#3A3F8C',   // night indigo  — maariv; own hue, events/shiurim keep the purple
  cemetery:  '#5C6670',   // muted slate   — cemeteries / burial
  marriage: '#9C4668',

  // ── System states ───────────────────────────────────────────────────────
  success: '#1B6B47',   // = kosher green
  warning: '#C2600A',   // = shacharit amber
  danger:  '#C0392B',   // red — closed / invalid / errors

  // ── Backgrounds ─────────────────────────────────────────────────────────
  background:     '#F4F7FC',   // soft blue-white (screen bg)
  cardBackground: '#FFFFFF',   // clean white (cards)

  // ── Text hierarchy ──────────────────────────────────────────────────────
  text:          '#0F1E38',   // near-black navy
  textSecondary: '#4A5A7A',   // slate blue
  textMuted:     '#627196',   // muted blue-grey (4.5:1 on white)

  // ── Borders & utility ───────────────────────────────────────────────────
  border:  '#D0DAF0',
  white:   '#FFFFFF',
  shadow:  'rgba(15,30,56,0.08)',

  // ── Legacy aliases (keep old references working without change) ──────────
  accent:      '#4A90D4',   // = primaryLight
  accentLight: '#C8DEFF',   // light blue (on-dark text accent)
};

export const Fonts = {
  regular: 'System',
  bold:    'System',
};

export const Spacing = {
  xs:  4,
  sm:  8,
  md:  16,
  lg:  24,
  xl:  32,
  xxl: 48,
};

export const Radius = {
  sm:   8,
  md:   12,
  lg:   20,
  full: 999,
};

export const Shadow = {
  card: {
    shadowColor: '#0F1E38',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
};

/**
 * The shell every list card wears: background, corner, padding, the gap to the
 * next one, and the shadow. What goes *inside* a card is its own business —
 * this is only the part that should look the same everywhere.
 *
 * It was already the same in three places and quietly different in three
 * others: the synagogue rows sat Spacing.sm apart while everything else used
 * Spacing.md, the prayer rows used a bare 10, and the gemach cards had a larger
 * corner and a border no other card carried. Nothing chose those differences;
 * they accumulated because each card declared its own shell.
 */
export const CardShell = {
  backgroundColor: Colors.cardBackground,
  borderRadius:    Radius.md,
  padding:         Spacing.md,
  marginBottom:    Spacing.md,
  ...Shadow.card,
};

/**
 * The same shell for a card with something running to its edge — the prayer
 * rows' coloured spine, a full-bleed image. Padding moves inside, and overflow
 * is clipped so the corner still rounds over whatever reaches it.
 */
export const CardShellFlush = {
  ...CardShell,
  padding:  0,
  overflow: 'hidden' as const,
};
