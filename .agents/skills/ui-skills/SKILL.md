---
name: ui-skills
description: Use before UI-related work to select and apply focused UI design engineering guidelines (`baseline-ui`, `improve-ui`, `fixing-accessibility`, `fixing-motion-performance`, `fixing-metadata`, `create-design-md`, etc.) via local references or `npx ui-skills`.
license: MIT
metadata:
  author: ibelick
  version: "1.0.0"
---

# UI Skills

Routing layer and curated skill collection for UI engineering, visual polish, accessibility, motion performance, and design reviews (from `https://github.com/ibelick/ui-skills`).

## Protocol

1. Decide if the task is UI-related.
2. If not, return `no skill needed`.
3. Identify the most specific UI angle needed (visual polish, layout/typography cleanup, accessibility, motion performance, design-system audit, etc.).
4. Load the smallest useful skill context from the bundled local references below (preferred, offline-ready) or inspect the live registry via `npx ui-skills`.
5. Implement or review using that context.

## Bundled Local Skills (`references/`)

- [baseline-ui](./references/baseline-ui/SKILL.md) — Prevent AI-generated UI slop; enforce clean spacing, hierarchy, typography, and interaction defaults.
- [improve-ui](./references/improve-ui/SKILL.md) — Audit an existing product surface against its own design language and produce structured UI improvement plans.
- [fixing-accessibility](./references/fixing-accessibility/SKILL.md) — Fix keyboard navigation, focus rings, contrast, ARIA semantics, and accessible controls.
- [fixing-motion-performance](./references/fixing-motion-performance/SKILL.md) — Keep animations on compositor properties (`transform`, `opacity`) and avoid layout thrashing.
- [fixing-metadata](./references/fixing-metadata/SKILL.md) — Audit and fix HTML metadata, titles, icons, and social/SEO tags.
- [create-design-md](./references/create-design-md/SKILL.md) — Document an application's tokens, palette, typography, and component patterns in `DESIGN.md`.
- [component-canvas](./references/component-canvas/SKILL.md) — Structure interactive component inspection and showcase canvases.
- [create-canvas](./references/create-canvas/SKILL.md) — Create visual canvas workspaces for UI exploration.
- [device-frames](./references/device-frames/SKILL.md) — Present responsive previews inside realistic viewport/device frames.

## Selection Rules

- Prefer 1 skill.
- Use 2 only when the task needs two clear angles.
- Use 3 only for broad review, redesign, or multi-surface work. Never use more than 3.
- Prefer specific skills over broad skills.

## CLI (Live Registry)

```bash
npx ui-skills start
npx ui-skills categories
npx ui-skills list --category <category>
npx ui-skills get <slug>
```
