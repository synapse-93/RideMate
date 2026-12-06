---
name: ridemate-verify-gate
description: Verify RideMate builds, tests, Prisma 7 lock, and domain security invariants before completing any major change.
---
# RideMate Verification Gate
Before finishing, verify all invariants hold:
- Prisma locked at `prisma@7` (`npx prisma@7 validate`), never Prisma 8.
- Women-Only rides remain strictly server-enforced (`gender === "FEMALE"`).
- Seat mutations remain inside `prisma.$transaction(...)`.
- No `fs.writeFile` in `src/app/api/**`; no paid APIs added; `"Demo Simulation"` badges preserved where simulated.
- Run and pass: `npx prisma@7 validate`, `npx tsc --noEmit`, `npm run test`, `npm run lint`, and `npm run build`.
