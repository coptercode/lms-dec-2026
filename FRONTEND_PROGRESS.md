# Frontend progress
## Done
- Phase 1 inspection (build passes; no old branding found by text search in src and index.html).
- Pages lazy-loaded in src/App.tsx; src/assets/auth-hero.jpg compressed.
## Checklist
- [ ] Reviewer, Super Admin and Support menu items all show the same screen (components ignore activeRoute). Fix first.
- [ ] Check sidebar full height in a browser (code uses fixed inset-y-0 + h-full).
- [ ] Replace hardcoded hex colours with theme variables.
- [ ] Mobile drawer: Escape to close, focus handling.
- [ ] Phases 2-7: design system, authentication, dashboards, module pages, Treasure Hunt.
- [ ] Phase 8: viewport, accessibility and interaction tests (none done yet). No lint script exists.

## Session 2
- Student dashboard: added components/student/LearningJourney.tsx (replaces the lock warning and bottom banner), tablet two-column widgets, two stat cards per row from 400px, keyboard-usable stat cards. Build passes; not yet checked in a browser.
- Next: visual check, then Reviewer / Super Admin / Support menus, then other role dashboards.

## Session 3
- Indigo/teal notebook theme and hover effects (src/index.css, index.html). Not yet checked in a browser.
- Still open: Reviewer / Super Admin / Support menus show one screen.
