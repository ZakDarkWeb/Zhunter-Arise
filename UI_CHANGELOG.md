# Zhunter Arise — UI/UX Redesign Changelog

**Target Aesthetic:** Clean modern Linear / Notion / Vercel dashboard (neutral slate/zinc surfaces, single indigo accent, AA contrast, both Dark and Light mode).
**Backup:** Created at `../Friends_v9.9.5_backup_before_ui/` prior to edits.
**Modified / Added Files:**
- `style.css` — Replaced cyberpunk `:root` and `body.light-mode` token layer with neutral zinc/slate + indigo tokens.
- `ui-polish.css` — New clean override layer linked after `style.css` (preserves all existing selectors, IDs, classes, and `data-*` attributes).
- `sidepanel.html` — Linked `ui-polish.css` after `style.css`.
- `zhunter_enhancements.js` — Added `#themeToggleBtn` SVG guard (`syncThemeToggleIcon`) and moved `.temu-rv-copy-title-btn` inline dark colors to CSS variables.

---

## Token Table

| Token | Dark (`:root`) | Light (`body.light-mode`) |
|---|---|---|
| `--bg` | `#0B0B0F` | `#F7F7F8` |
| `--surface` | `#121218` | `#FFFFFF` |
| `--surface-2` | `#18181F` | `#F1F1F4` |
| `--surface-3` | `#202029` | `#E6E6EC` |
| `--hover` | `#22222C` | `#EBEBF0` |
| `--input` | `#14141B` | `#FFFFFF` |
| `--line` | `#26262F` | `#E4E4E7` |
| `--line-2` | `#343440` | `#D4D4D8` |
| `--ink` | `#EDEDF0` | `#18181B` |
| `--ink-2` | `#A1A1AA` | `#52525B` |
| `--ink-3` | `#8E8E99` | `#6B6B76` |
| `--accent` | `#6366F1` | `#4F46E5` |
| `--accent-hover` | `#818CF8` | `#4338CA` |
| `--accent-ink` | `#A5B4FC` | `#4338CA` |
| `--ok` / `--warn` / `--bad` | `#22C55E` / `#F59E0B` / `#EF4444` | `#16A34A` / `#D97706` / `#DC2626` |

---

## Changes per Screen

- **Header & Tab Nav:** Compact 48px header with 28px logo, clean `ARISE` pill, `v10.2.0 by Basit · Product Hunter`, 32px icon buttons, and a sticky underline tab bar (`38px` height).
- **Hunt (`#tab-images`):** Neutral segmented `Images / Videos` sub-nav, removed rainbow/gradient card borders, unified light/dark `.empty` / `.img-tab-empty` card styling, single `<select>` dropdown arrow.
- **Bulk (`#tab-bulk`):** Neutral 3-column stat cards (`Tabs / Done / Failed`), clear primary (`Hunt all open tabs`) vs secondary (`Temu Upload`) hierarchy, clean toggle rows, wrapping queue action buttons at 320px, readable Light-mode `Columns` checklist, and removed neon left streak on `.bulk-tab-row`.
- **Library (`#tab-library`):** Wrapping store & status filter chips (zero horizontal overflow at 320px, 360px, and 420px), `32px` left padding on `#masterSearchInp` so the search icon clears placeholder text, high-contrast `Cards / Dense` switcher, and Light-mode empty cards.
- **Settings (`#tab-settings`):** Clean section cards, non-wrapping labels, unclipped `Laser / Dual / Wave` and `Square / Round / Curved` segmented buttons, and proper Light-mode surface/label contrast inside `Border Thickness & Glow`.
- **Toasts, Modals & Footer:** Compact toast stack (max 2 visible, theme-aware Light/Dark styling, non-overlapping), clean modal backdrop & borders, and crisp `by Basit` pill in the footer.

---

## 9 Problems Checklist

1. ✅ **Toast bug / clutter:** Styled as a compact 2-item max stack above the footer with theme-aware Light/Dark colors. *(Note: the initial `"No videos found on this page"` trigger itself lives in obfuscated `sidepanel.js`.)*
2. ✅ **Light mode broken in places:** Fixed `#themeToggleBtn` invisible sun icon (`.ico-sun { display: block !important }` + `syncThemeToggleIcon()`), `.empty`/`.bulk-empty`/`.img-tab-empty` cards, `Columns` checklist text, and Settings accent customiser contrast.
3. ✅ **Header too busy at 320px:** Compacted logo (`28px`), spacing, and `32px` icon buttons; zero horizontal overflow at `320px`.
4. ✅ **Hunt tab:** Removed random gradient border, fixed Light-mode empty card & single `<select>` dropdown arrow.
5. ✅ **Bulk tab:** Neutral stat row, clear primary/secondary button hierarchy, proper checkbox rows, and clean wrapping at `320px`.
6. ✅ **Library tab:** Fixed horizontal overflow at `320px`, `360px`, and `420px` (`maxChildRight <= viewport`), fixed search icon overlap and `Cards` contrast.
7. ✅ **Settings tab:** Fixed segmented button vertical clipping, label wrapping, slider spacing, and Light-mode contrast.
8. ✅ **Inconsistency overall:** Unified button heights (`28 / 32 / 36px`), `32px` inputs/selects, single dropdown arrow, and system font stack (`--mono` reserved for counters/numbers).
9. ✅ **Accessibility:** Improved `--ink-3` contrast, visible `:focus-visible` ring on all interactive controls, `>= 32px` hit targets, and `prefers-reduced-motion` support.

---

## Limitations (Obfuscated JS)

- The `"No videos found on this page"` toast trigger on initial load originates in obfuscated `sidepanel.js` and cannot be suppressed without editing `sidepanel.js`.
- `Escape` key dismissal on JS-opened modals (such as `Temu Upload`) and `History` tab label truncation inside JS-generated modal markup at `320px` are controlled by obfuscated `sidepanel.js`.
