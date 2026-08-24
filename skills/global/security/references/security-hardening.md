# Security Hardening Recipes

Copy-paste defenses backing `../SKILL.md`.

## Auth Middleware (Express/Hono-style, deny-by-default)

```ts
import { createHmac, timingSafeEqual } from "crypto";

type User = { id: string; role: "user" | "admin" };

export function requireAuth(handler: (req: Request, user: User) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!token) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Missing token" } }, { status: 401 });
    const user = await verifySession(token);            // signature + expiry + revocation list
    if (!user) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Invalid token" } }, { status: 401 });
    return handler(req, user);
  };
}

// Ownership check INSIDE the handler — middleware auth ≠ object authz (IDOR defense)
export async function getOrder(req: Request, user: User) {
  const order = await db.orders.findById(req.params.id);
  if (!order || order.userId !== user.id) {
    // 404, not 403 — do not leak existence of other users' resources
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  }
  return Response.json({ data: order });
}

export function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
```

## CSRF Defense (double-submit + SameSite)

```ts
import { randomBytes } from "crypto";

// Issue: cookie csrfToken (SameSite=Lax) + hidden form field with same value
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const cookieToken = req.cookies.csrfToken;
  const headerToken = req.headers["x-csrf-token"] ?? req.body?._csrf;
  if (!cookieToken || !headerToken || !constantTimeEquals(cookieToken, headerToken)) {
    return res.status(403).json({ error: { code: "CSRF_FAILED", message: "Invalid CSRF token" } });
  }
  next();
});
// SameSite=Lax on the session cookie is the first line; the token check is the second.
```

## Content-Security-Policy (strict, nonce-based)

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'nonce-{RANDOM_PER_RESPONSE}' 'strict-dynamic';
  style-src 'self';
  img-src 'self' data:;
  object-src 'none';
  base-uri 'none';
  frame-ancestors 'none';
  form-action 'self';
  upgrade-insecure-requests;
```

Start in report-only mode (`Content-Security-Policy-Report-Only`) for one sprint, fix violations, then enforce.

## SSRF Guard

```python
import ipaddress, socket
from urllib.parse import urlparse

BLOCKED_NETS = [ipaddress.ip_network(n) for n in (
    "127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
    "169.254.0.0/16",       # cloud metadata endpoint lives here — 169.254.169.254
    "::1/128", "fc00::/7", "fe80::/10",
)]
ALLOWED_HOSTS = {"api.partner.example.com", "webhooks.trusted.example.net"}

def validate_outbound_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("https",):
        raise ValueError("https only")
    if parsed.hostname not in ALLOWED_HOSTS:
        raise ValueError("host not allowlisted")
    for family, _, _, _, sockaddr in socket.getaddrinfo(parsed.hostname, 443):
        ip = ipaddress.ip_address(sockaddr[0])
        if any(ip in net for net in BLOCKED_NETS):
            raise ValueError("resolved to blocked network")
```

Re-validate at request time (DNS rebinding): pin the validated IP for the actual connection, or use an egress proxy with the same allowlist.

## Secure Headers (full set)

```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Cross-Origin-Opener-Policy: same-origin
```

## Session Cookie Config

```python
response.set_cookie(
    "session", token,
    httponly=True, secure=True, samesite="Lax",
    max_age=900,               # 15 min access token; refresh via rotation
    path="/",
)
```

Refresh rotation: on refresh, invalidate the presented refresh token server-side and issue a new one; reuse of an already-rotated token = theft signal → kill the whole session family.
