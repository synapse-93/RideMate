---
name: code-declutter
description: Audit and simplify RideMate code by removing dead exports, duplicated polling/fetch hooks, and bloated page files while keeping strict TypeScript.
---
# Code Declutter
- Delete unused components, dead exports, and redundant client polling loops.
- Keep route `page.tsx` files thin; move heavy state and UI blocks into focused feature components.
- Preserve strict TypeScript (`zero any`, `zero @ts-ignore` / `@ts-expect-error`) and never break working Prisma/Zod API routes.
