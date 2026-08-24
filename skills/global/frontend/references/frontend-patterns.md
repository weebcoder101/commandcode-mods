# Frontend Patterns

Copy-paste implementations backing `../SKILL.md`.

## Error Boundary

```tsx
import { Component, type ReactNode } from "react";

type Props = { fallback: ReactNode; children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error, info: { componentStack: string }) {
    // report to your monitoring sink — do not swallow silently
    console.error("UI crash", error, info.componentStack);
  }
  render() {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}

// Usage: wrap route-level subtrees so one panel failing ≠ blank app
<ErrorBoundary fallback={<p>Panel failed to load. <button onClick={() => location.reload()}>Retry</button></p>}>
  <ReportPanel />
</ErrorBoundary>
```

## Form Recipe (validation on blur + submit)

```tsx
type Errors = Partial<Record<"email" | "quantity", string>>;

function OrderForm({ onSubmit }: { onSubmit: (v: { email: string; quantity: number }) => Promise<void> }) {
  const [values, setValues] = useState({ email: "", quantity: 1 });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const validate = (v: typeof values): Errors => ({
    email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email) ? undefined : "Enter a valid email",
    quantity: v.quantity >= 1 ? undefined : "Must be at least 1",
  });

  useEffect(() => setErrors(validate(values)), [values]);   // derived, single source

  const show = (f: keyof Errors) => (touched[f] ? errors[f] : undefined);

  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setTouched({ email: true, quantity: true });
      const errs = validate(values);
      if (Object.values(errs).some(Boolean)) return;
      setSubmitting(true);
      try { await onSubmit(values); } finally { setSubmitting(false); }
    }}>
      <label htmlFor="email">Email</label>
      <input id="email" value={values.email} aria-invalid={!!show("email")}
        aria-describedby="email-error"
        onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
        onBlur={() => setTouched((t) => ({ ...t, email: true }))} />
      {show("email") && <p id="email-error" role="alert">{show("email")}</p>}

      <button disabled={submitting}>{submitting ? "Placing…" : "Place order"}</button>
    </form>
  );
}
```

## Modal With Focus Trap

```tsx
function Modal({ onClose, title, children }: { onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, button, [tabindex]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = Array.from(ref.current.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])'
        )).filter((el) => !el.hasAttribute("disabled"));
        if (f.length === 0) return;
        const first = f[0], last = f[f.length - 1];
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus(); };  // restore focus
  }, [onClose]);

  return (
    <div className="fixed inset-0 grid place-items-center bg-black/50">
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
           className="rounded-xl bg-surface p-6 shadow-xl">
        {children}
        <button onClick={onClose} aria-label="Close dialog">×</button>
      </div>
    </div>
  );
}
```

## Virtualized List

```tsx
import { useVirtualizer } from "@tanstack/react-virtual";

function RowList({ items }: { items: { id: string; label: string }[] }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 48,
    overscan: 8,
  });
  return (
    <div ref={parentRef} className="h-[600px] overflow-auto">
      <div style={{ height: virt.getTotalSize(), position: "relative" }}>
        {virt.getVirtualItems().map((row) => (
          <div key={items[row.index].id}                      // stable key: id, NEVER index
               style={{ position: "absolute", top: 0, transform: `translateY(${row.start}px)`,
                        height: row.size, width: "100%" }}>
            {items[row.index].label}
          </div>
        ))}
      </div>
    </div>
  );
}
```

## Vite Config Essentials

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": { target: process.env.API_PROXY_URL ?? "http://localhost:3000", changeOrigin: true } },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: { vendor: ["react", "react-dom"], charts: ["recharts"] },  // split heavy libs
      },
    },
  },
});
```

Secrets: only variables prefixed `VITE_` reach the client bundle — they are PUBLIC. Real secrets stay on the server; the browser calls your API, which holds them.
