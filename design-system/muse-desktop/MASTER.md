# Design System Master File

> **Muse Desktop: đọc mục "Áp dụng cho Muse Desktop" ở cuối file trước.** Mục đó thắng phần tự sinh
> (bảng màu, font, page pattern, component spec) vì app là ứng dụng desktop có hệ theme riêng.

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Muse Desktop
**Generated:** 2026-12-22 22:32:33
**Category:** Coding Bootcamp
**Design Dials:** Density 7/10 (Standard)

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#0F172A` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#1E293B` | `--color-secondary` |
| On Secondary | `#FFFFFF` | `--color-on-secondary` |
| Accent/CTA | `#22C55E` | `--color-accent` |
| On Accent/CTA | `#0F172A` | `--color-on-accent` |
| Background | `#020617` | `--color-background` |
| Foreground | `#F8FAFC` | `--color-foreground` |
| Card | `#0E1223` | `--color-card` |
| Card Foreground | `#F8FAFC` | `--color-card-foreground` |
| Muted | `#1A1E2F` | `--color-muted` |
| Muted Foreground | `#94A3B8` | `--color-muted-foreground` |
| Border | `#334155` | `--color-border` |
| Destructive | `#EF4444` | `--color-destructive` |
| On Destructive | `#000000` | `--color-on-destructive` |
| Ring | `#FFFFFF` | `--color-ring` |

**Color Notes:** Terminal dark + success green

### Typography

- **Heading Font:** Inter
- **Body Font:** Inter
- **Mood:** dark, cinematic, technical, precision, clean, premium, developer, professional, high-end utility
- **Google Fonts:** [Inter + Inter](https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
```

### Spacing Variables

*Density: 7/10 — Standard*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #22C55E;
  color: #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #F8FAFC;
  border: 2px solid #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #020617;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #0F172A;
  outline: none;
  box-shadow: 0 0 0 3px #0F172A20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Dark Mode (OLED)

**Keywords:** Dark theme, low light, high contrast, deep black, midnight blue, eye-friendly, OLED, night mode, power efficient

**Best For:** Night-mode apps, coding platforms, entertainment, eye-strain prevention, OLED devices, low-light

**Key Effects:** Minimal glow (text-shadow: 0 0 10px), dark-to-light transitions, low white emission, high readability, visible focus

### Page Pattern

**Pattern Name:** Hero + Testimonials + CTA

- **Conversion Strategy:** Social proof before CTA. Use a concise set of verified testimonials with photo, name, and role. CTA after social proof. Provide previous/next and pause controls; stop rotation on focus, hover, and reduced motion; announce slide position. Previous/next buttons and keyboard controls must expose every slide without dragging.
- **CTA Placement:** Hero (sticky) + Post-testimonials
- **Section Order:** Hero > Problem statement > Solution overview > Testimonials carousel > CTA

---

## Anti-Patterns (Do NOT Use)

- ❌ Light mode only
- ❌ Hidden results

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile

---

## Áp dụng cho Muse Desktop (ưu tiên hơn phần tự sinh ở trên)

Sinh bằng `ui-ux-pro-max` (`"desktop AI coding tool modern 2026" --design-system --persist -p "Muse Desktop" --density 7`, Task 20, UI-04).
Bộ sinh trả về pattern landing page (Hero + Testimonials) và bảng màu/font web; các phần đó không áp dụng cho app desktop. Quy tắc thật:

- **Loại sản phẩm:** công cụ AI coding chạy trên desktop (Electron, Windows trước, Linux sau). Không có landing page, testimonial, CTA marketing. Bố cục: sidebar trái, thanh tab, khung chat có composer, popup `Dialog`.
- **Màu:** không dùng hex cố định trong component. Màu lấy từ `applyPalette()` (`src/renderer/themes.ts`, 7 họ theme Muse sáng + tối, 24 theme TUI, 9 màu nhấn) qua biến `--bg`, `--panel`, `--surface`, `--surface2`, `--border`, `--fg`, `--muted`, `--accent`, `--accent-fg`, `--accent-soft`, `--accent-ink`, `--green`, `--yellow`, `--red`, `--blue`, `--purple`. Chữ trên nền nhạt/tô màu giữ ≥ 4.5:1 (`--accent-ink`). Hỗ trợ cả sáng và tối (khác với "Dark Mode only" ở trên).
- **Font:** font hệ thống, không tải Google Fonts (app chạy offline): `--sans` Segoe UI Variable Text, `--display` Segoe UI Variable Display, `--mono` Cascadia Code. Cỡ chữ gốc 14px × `--font-scale` (cài đặt "Cỡ chữ"), line-height 1.5; nội dung chat 1.6.
- **Icon:** SVG nội bộ (`src/renderer/components/icons.tsx`), không emoji.
- **Chuyển động:** `--dur-fast` 150ms, `--dur` 200ms, `--dur-slow` 250ms, `--ease`; về 0 khi `prefers-reduced-motion` hoặc cài đặt "Giảm chuyển động" (`data-motion='reduce'`).
- **Focus:** `:focus-visible` luôn có viền 2px màu nhấn (`outline-offset: 2px`); input có quầng 3px. Không bỏ focus ring khi thu gọn.
- **Màn hình mục tiêu:** cửa sổ tối thiểu 920×600 px CSS. Scaling Windows 100/125/150% trên màn 1920×1080 cho vùng nhìn 1920×1080, 1536×864, 1280×720 px CSS; giao diện không tràn ngang, không cắt nội dung ở cả ba mức (E2E `density.spec.ts`).

### Mật độ (UI-04)

Hai mức, đặt bằng `data-density` trên `<html>` (Cài đặt ▸ Giao diện ▸ Mật độ, prefs `density`). Mặc định `comfortable` đã gọn hơn bản 0.6 (control 37px → 34px, sidebar 268px → 256px, thanh tab 52px → 46px). Token nằm ở `src/renderer/styles/tokens.css`; component chỉ dùng token, không đặt số cứng cho chiều cao control.

| Token | Thoải mái (mặc định) | Gọn | Dùng cho |
|---|---|---|---|
| `--hit-min` | 32px | 32px | Vùng bấm tối thiểu của mọi control (kể cả nút nhỏ, qua `::after` mở rộng) |
| `--ctl-h` | 34px | 32px | Chiều cao nút, input, select, ô tìm, mục menu, mục nav, tab |
| `--ctl-h-sm` | 30px | 28px | Nút/input `.small`, segmented (vùng bấm vẫn 32px) |
| `--ctl-py` / `--ctl-px` | 6px / 13px | 5px / 10px | Padding nút, input |
| `--nav-py` | 6px | 5px | Mục sidebar, mục nav Cài đặt |
| `--item-py` | 6px | 4px | Dòng session, dòng dự án, mục menu |
| `--row-py` | 8px | 5px | Dòng danh sách trong thẻ |
| `--gap` | 12px | 8px | Khoảng cách giữa thẻ/khối |
| `--pad-card` | 14px | 10px | Padding thẻ |
| `--pad-page-y` / `--pad-page-x` | 22px / 26px | 16px / 20px | Padding màn hình |
| `--pad-modal-x` | 20px | 16px | Padding ngang của popup |
| `--sidebar-w` | 256px | 248px | Độ rộng sidebar trái (nút "Cuộc trò chuyện mới" + gợi ý phím tắt phải vừa) |
| `--tabbar-h` | 46px | 40px | Thanh tab |
| `--header-h` | 54px | 46px | Header của chat |

Quy tắc: control mới dùng `min-height: var(--ctl-h)` (hoặc `--ctl-h-sm`), không dùng chiều cao cố định nhỏ hơn `--hit-min`; nút icon nhỏ (`.icon-btn.tiny`, `.btn.tiny`, `.tab-close`) giữ kích thước nhìn thấy nhưng có lớp `::after` mở vùng bấm lên `--hit-min`.
