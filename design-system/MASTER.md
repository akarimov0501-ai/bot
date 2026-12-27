# Ecotizim Do'kon — Design System (MASTER)

> Source of truth for UI/UX architecture, semantic color tokens, WCAG 2.1 AA accessibility, and responsive layout rules based on `ui-ux-pro-max` priorities.

---

## 1. Architecture & Dual-Layer Theme Model

The frontend operates on two clearly separated visual layers:

1. **Platform Shell (`--platform-*`)** — Used on `Catalog`, `Orders`, `Constructor`, and error/loading states.
   - Aesthetic: **Editorial Porcelain + Kiln Cobalt + Ishqor Teal** (high-clarity light surface with optional dark support via tokens).
   - Never mix ad-hoc `zinc-*` + `indigo-*` palettes into platform tools; `Constructor` must share the same platform identity as `Catalog` and `Orders`.
2. **Dynamic Storefront (`--shop-*`)** — Used inside `StorefrontView`, `CartButton`, `CartSheet`, `CheckoutModal`, and `ProductDetailSheet`.
   - Driven by merchant `ThemeConfig` via `ThemeProvider`.
   - All derived colors (`--shop-on-primary`, `--shop-muted`, `--shop-surface-2`, `--shop-border`, `--shop-primary-soft`, `--shop-primary-glow`) are computed safely in JS with WCAG contrast guarantees and no unguarded `color-mix()` dependencies.

### Storefront styles (`theme.style`)
- Defined in `src/data/shopStyles.ts`: `classic`, `minimal`, `sweet`, `premium`, `bazaar`. A style sets fonts, hero, product card and category chip look; merchants can still override colors, radius and layout.
- Variants live in lookup maps: `heroByStyle`, `cardSkins`, `chipSkins`. Use `.shop-heading` for storefront headings so they follow the style's font.
- New styles must also be added to `_VALID_STYLES` in `backend/app/api/v1/shops.py`, otherwise the backend silently falls back to `classic`.

### Storefront blocks (`theme_config.blocks`)
- Merchant-added blocks are placed in `sections_order` / `sections_hidden` as `block:<id>`. Types and limits live in `src/data/shopBlocks.ts` and must match `backend/app/services/shop_blocks.py`.
- Incomplete or expired blocks are hidden from buyers; `getBlockIssue` supplies the reason shown in the Constructor and the page editor.
- `link_url` and `video_url` are normalized on both sides (`src/data/shopLinks.ts`, `shop_blocks.py`): only http(s), `tel:` and Telegram targets, only YouTube videos. Never render a merchant URL that skipped this.

### Shop pages (`theme_config.pages`)
- The home page is `ThemeConfig` itself; extra pages live in `pages`. All blocks share one `blocks` list, and a page's `sections_order` decides where a block appears. A block belongs to exactly one page.
- Read and change layouts through `getLayout` and the `pageId` argument of the operations in `shopBlocks.ts`. Code that should touch only the home page (templates, AI setup) uses `getHomeBlocks`.
- A page `id` is also its URL and never changes after creation. In-shop links use `PageLink`. Limits must match `shop_blocks.py`.

### Page editor (`/editor/:slug`, flag `page_editor`)
- The canvas is the real `StorefrontView`. Text becomes editable only inside `EditingContext`, through `EditableText`; the buyer storefront has no provider and renders plain text. New storefront text a merchant owns should use `EditableText`.
- Every change goes through `usePageDraft().update`, so undo, autosave and publish keep working. Never call the theme API directly from the editor.
- Drag handles must also work from the keyboard (arrow keys).

### Industry templates (`src/data/shopTemplates.ts`)
- One template per `SHOP_CATEGORY_TYPES` value. Applying one keeps the merchant's texts and blocks and only fills gaps.
- Template copy must not make promises for the merchant (warranty, free delivery, ratings); reviews are never prefilled, by templates or by AI setup.

### Shared UI Primitives (`src/components/ui/`)
- `Button.tsx` — Primary, outline, ghost, soft variants with `min-h-[44px]` default touch ergonomics.
- `BottomSheet.tsx` — Unified accessible dialog/sheet primitive (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focus trap, Escape close, focus restoration, `100dvh`, `safe-area-inset-bottom`, responsive desktop centering).
- `icons.tsx` — Stroke SVG icons (`aria-hidden="true"`). Never use raw emojis as functional UI icons.

---

## 2. Semantic Color Tokens

### Platform Tokens (`:root`)
| Token | Value | Role |
|---|---|---|
| `--platform-bg` | `#EEF2F5` | Page canvas (Porcelain) |
| `--platform-surface` | `#FFFFFF` | Cards, inputs, elevated panels |
| `--platform-surface-2` | `#D7E5E2` | Filter workbench, secondary containers (Celadon Mist) |
| `--platform-surface-subtle` | `#E3ECEA` | Hover states, subtle badges |
| `--platform-ink` | `#102542` | Primary text & headings (Kiln Cobalt) |
| `--platform-ink-muted` | `#465A73` | Secondary text (WCAG AA ≥ 4.5:1 on `#FFFFFF` and `#EEF2F5`) |
| `--platform-brand` | `#1A6B72` | Primary interactive accent (Ishqor Teal, ≥ 4.5:1 with `#FFFFFF`) |
| `--platform-on-brand` | `#FFFFFF` | Text on brand surface |
| `--platform-accent` | `#C98A2C` | Editorial highlight (Saffron Ochre — decorative or paired with dark ink `#102542`) |
| `--platform-border` | `rgba(16, 37, 66, 0.14)` | Crisp dividers and card borders |
| `--platform-danger` | `#B42318` | Destructive actions & error text |
| `--platform-danger-soft` | `rgba(180, 35, 24, 0.10)` | Error banners |
| `--platform-success` | `#157F4A` | Saved / positive feedback |
| `--platform-success-soft` | `rgba(21, 127, 74, 0.12)` | Success badges |
| `--platform-warning` | `#9A5B13` | Warning text |
| `--platform-warning-soft` | `rgba(201, 138, 44, 0.16)` | Warning banners |

### Dynamic Storefront Tokens (`ThemeContext.tsx`)
- `--shop-on-primary`: Computed using exact **WCAG 2.1 contrast ratio** comparing `#09090B` vs `#FFFFFF` against `--shop-primary` (picks whichever yields higher contrast; avoids the broken `luminance > 0.45` threshold).
- `--shop-primary-text`: Use it for text and icons in the shop's primary color (prices, links). It equals `--shop-primary` when that is readable, otherwise it moves toward the text color until it reaches 4.5:1 on `--shop-card` and `--shop-bg`. `--shop-primary` itself is for fills and borders only.
- `--shop-muted`: Computed opaque/blended color guaranteed to maintain ≥ 4.5:1 contrast against `--shop-card` and `--shop-bg` in both light and dark modes.
- `--shop-danger`, `--shop-success`, `--shop-warning`: Mode-aware semantic status tokens (never hardcode `text-rose-400` or `text-emerald-400` on arbitrary shop backgrounds).
- `mode: 'auto'`: Reactively subscribes to `window.matchMedia('(prefers-color-scheme: dark)')` and Telegram `themeChanged` events.

---

## 3. Typography Rules
- **Display:** `Bricolage Grotesque` (`.font-display`) for page headings, shop titles, KPI figures.
- **Body:** `Onest` for body copy, controls, labels.
- **Numeric alignment:** Always apply `tabular-nums` to prices, counts, timers, and order numbers.
- **Minimum sizes:**
  - Body text: `14px–16px` (`text-sm` / `text-base`).
  - Inputs on mobile: **`16px` (`text-base sm:text-sm`)** to prevent iOS WebView auto-zoom on focus.
  - Captions/metadata: minimum `12px` (`text-xs`); avoid `10px` body/control text.

---

## 4. Accessibility (WCAG 2.1 AA — CRITICAL)
1. **Viewport Zoom:** Never use `user-scalable=no` or `maximum-scale=1.0`. Use `width=device-width, initial-scale=1.0, viewport-fit=cover`.
2. **Touch Targets:** Minimum `44×44px` (`min-h-[44px] min-w-[44px]`) for all primary mobile interactive controls (quantity steppers, close buttons, icon actions, chips where practical).
3. **Keyboard & Focus:**
   - Never strip focus indicators with `outline-none` without adding `focus-visible:ring-2`.
   - Clickable cards (`ProductCard`) must be keyboard-accessible (semantic `<button>` or `role="button"` + `tabIndex={0}` + Enter/Space handler).
   - Accordions (`Orders`) must expose `aria-expanded`.
   - Switches (`Toggle`) must expose `role="switch"` and `aria-checked`.
   - Labels (`Field`) must bind to inputs via `useId()` (`htmlFor` / `id`).
4. **Dialogs / Sheets:** Every modal must use `BottomSheet` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Tab focus trap, Escape close, focus return).
5. **Motion:** Respect `@media (prefers-reduced-motion: reduce)` for all animations and transitions.

---

## 5. Responsive Layout & Telegram Mini App Rules
- Use `100dvh` (`min-h-[100dvh]`, `max-h-[92dvh]`) instead of `100vh` across all pages and modals.
- Apply `pb-[calc(1rem+env(safe-area-inset-bottom))]` on bottom sheets, floating CTAs, and page footers.
- Modals open as bottom sheets on mobile (`items-end rounded-t-3xl`) and center on `sm:`+ (`sm:items-center sm:rounded-3xl`).
- `Constructor` on mobile (`< lg`) provides an explicit **Tahrirlash / Ko'rish** switcher so merchants immediately reach editing controls without scrolling past the preview frame.
- Every sheet in the buyer storefront calls `useOverlayBack(open, onClose)` (`src/utils/overlayBack.ts`), so browser and Telegram "back" close the sheet instead of leaving the shop.
- A closed shop still accepts orders; `ClosedNotice` warns the buyer in the cart and at checkout.
- Prevent horizontal overflow globally with `overflow-x: clip` (preserving `position: sticky`).
