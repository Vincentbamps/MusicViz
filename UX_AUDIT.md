# MusicViz UI/UX audit — v1.6.0

Date: 2026-08-17

## References reviewed

- [WCAG 2.2 — Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html): content must reflow without two-dimensional scrolling at narrow equivalent widths.
- [WCAG 2.2 — Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html): pointer targets should be at least 24 × 24 CSS pixels, subject to documented exceptions.
- [WCAG 2.2 — Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html): normal text requires 4.5:1 contrast.
- [WCAG 2.2 — Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html): keyboard focus must remain visible.
- [Chrome `action` API](https://developer.chrome.com/docs/extensions/reference/api/action): action popups are constrained to 25×25–800×600 pixels.
- [Nielsen Norman Group — Data Tables: Four Major User Tasks](https://www.nngroup.com/articles/data-tables/): tables should support finding, comparing, opening, and acting on records; important identifiers should come first and filters/sorting must be discoverable.
- [Nielsen Norman Group — Clutter-Free Charts](https://www.nngroup.com/articles/clutter-charts/): remove chartjunk and avoid relying on color alone.
- [Nielsen Norman Group — Contrast in Charts](https://www.nngroup.com/articles/contrast-charts/): use titles, contrast, and annotations to establish hierarchy and communicate the takeaway.
- [Recharts accessibility guidance](https://github.com/recharts/recharts/wiki/Recharts-and-accessibility): use the accessibility layer and keyboard navigation without turning every point into a separate tab stop.

