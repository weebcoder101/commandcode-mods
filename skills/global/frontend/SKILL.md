---
name: frontend
description: "Build and review React + TypeScript + Vite + Tailwind frontends: component architecture, server-state hooks with TanStack Query, state placement rules, forms, accessibility (WCAG AA), rendering performance, bundle splitting, and testing. Use when creating or modifying components, pages, routes, or hooks; fixing layout/styling issues; wiring data fetching; choosing state management; or auditing UI performance and a11y."
chains_with:
  - lint-fixer
  - performance
metadata:
  version: 2.0.0
---

# Frontend — Clean Components, Fast UI

React 18+ function components, TypeScript strict, Vite, Tailwind.

## Component Patterns — Pick By Need

| Pattern | Use when | Shape |
|---|---|---|
| Presentation | Pure render from props, no fetching | `function StatCard({ label, value }: Props)` |
| Container | Owns data fetching / orchestration | Calls query hook, passes props down |
| Composition | Layout varies per usage | `children` + slot props, not prop explosions |
| Custom hook | Stateful logic reused by ≥2 components | `useXxx()` returning `{ data, isLoading }` |
| Error boundary | One subtree failing must not kill app | Class component OR `react-error-boundary` |

Rules:
- One component = one file; file ≤ 200 lines → split at the first natural seam.
- No business logic in presentation components; no JSX in utility modules.
- Side effects only inside hooks or event handlers — never during render.
- Props typed explicitly (`interface Props { ... }`); optional props get defaults via destructuring, not legacy `defaultProps`.
- Derive values during render instead of syncing state: if `b = f(a)`, `b` is NOT `useState`.

## Server State vs Client State

Decide per piece of state — most "global state" is actually server cache:

| State kind | Tool | Example |
|---|---|---|
| Server data | TanStack Query (`useQuery`/`useMutation`) | list of orders |
| Local UI | `useState` | modal open, input draft |
| Cross-tree client UI | Zustand store (small) | theme, sidebar collapse |
| URL-addressable view state | search params | `?page=2&tab=details` |
| Cross-component events | callback props / event emitter | toast trigger |

```ts
// Generic data hook — the ONE pattern every fetch goes through
export function useResource<T>(path: string) {
  return useQuery({
    queryKey: ["resource", path],
    queryFn: async (): Promise<T> => {
      const res = await fetch(path);
      if (!res.ok) throw new ApiError(res.status, await res.text()); // error STATE, not try/catch-in-render
      return res.json();
    },
    staleTime: 30_000,
  });
}
```

- Never mirror server data into `useState` (double source of truth). Transform in `select:` instead.
- Mutations invalidate: `onSuccess: () => qc.invalidateQueries({ queryKey: ["resource"] })`.
- Loading, empty, error, and success are four distinct renders — design all four before coding one.

## Styling (Tailwind)

- Define project colors as semantic theme tokens in `tailwind.config` (`bg-surface`, `text-muted`) — never raw palette hex scattered through components.
- Dark mode: author both sides (`bg-white dark:bg-neutral-900`) or token-only classes that flip automatically.
- Responsive: mobile-first — base styles are mobile, `sm:/md:/lg:` add complexity upward.
- Repeated class combos (>3 uses) → extract to a component or `@apply` in a named class; do not paste 12-class strings around.
- Animations: `transition-colors duration-200`; respect `motion-reduce:transition-none` on anything that moves.

## Accessibility — Non-Negotiables

- Semantic HTML first: `button` for actions, `a[href]` for navigation, `label` bound to every input (`htmlFor`). A `div onClick` fails review.
- Icon-only buttons need `aria-label`. Decorative images get `alt=""` (not missing alt).
- Every interactive element reachable and operable by keyboard; visible focus ring (`focus-visible:` styles are required, never `outline-none` alone).
- Contrast ≥ 4.5:1 text, ≥ 3:1 large text/UI borders.
- Modals: focus trap + `role="dialog"` + Escape closes + focus returns to trigger.
- Live regions (`aria-live="polite"`) for async status ("Saved", "3 errors").

## Performance

| Symptom | Fix first |
|---|---|
| Typing lag in big form/list | Uncontrolled inputs; memoized row components; virtualize >100 rows (`@tanstack/react-virtual`) |
| Whole tree re-renders on keystroke | Move state down / colocate; `useCallback` only for deps of memoized children |
| Slow initial load | Route-level code splitting: `lazy(() => import("./Page"))` + `<Suspense>` |
| Heavy charts/maps block paint | Lazy-load below fold; render skeleton placeholder |
| Bundle creep | `import debounce from "lodash-es/debounce"`; audit with `npx vite-bundle-visualizer` |

- `memo`/`useMemo`/`useCallback` are measurements-driven, not default — profile with React DevTools Profiler first.
- Images: explicit `width`/`height` (or aspect-ratio) to kill CLS; lazy-load below-fold images (`loading="lazy"`).

## Testing

- Test behavior through the DOM (Testing Library queries by role/label), never internals or snapshot dumps.
- Router-dependent tests wrap in `MemoryRouter`; query-dependent tests wrap in `QueryClientProvider` with `retry: false`.
- E2E: Playwright for critical paths only (login, checkout, primary flow).

## Failure Modes

| Symptom | Root cause | Fix |
|---|---|---|
| Infinite refetch loop | Query key contains unstable object/array identity | Key on primitives: `[id, page]`, not `[options]` |
| Stale UI after mutation | Missing invalidation | `invalidateQueries` in `onSuccess` |
| "Too many re-renders" | `setState` during render | Move to event handler or `useEffect` with correct deps |
| Effect fires twice in dev | StrictMode double-invocation | Effects must be idempotent; cleanup functions required |
| Flash of wrong theme | Theme read after first paint | Set theme synchronously in inline script before React hydrates |
| Hydration mismatch | Random/Date/locale values rendered server-side | Compute those in `useEffect` or pass from server deterministically |
| Focus lost after dialog closes | No focus restore | Save `document.activeElement`, restore on close |
| List jank while scrolling | Unvirtualized long list | Virtualize; stable keys (IDs, NEVER array index for reorderable lists) |

## Verification

```bash
npx tsc --noEmit                     # types
npx eslint src --max-warnings=0     # lint incl. react-hooks/exhaustive-deps
npx vitest run                       # unit/component
npm run build                        # production build succeeds
npx playwright test                  # e2e critical paths
```

A11y gate in CI: `npx @axe-core/cli http://localhost:4173 --exit` (against `vite preview` output).

Deep dives: `references/frontend-patterns.md` — error boundary implementation, form recipe, modal focus trap, virtualized list, Vite proxy config.
