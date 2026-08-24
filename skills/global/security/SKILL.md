---
name: security
description: "Security review and hardening: OWASP Top 10 checklist with concrete scanner commands (bandit, pip-audit, semgrep, trufflehog, npm audit, trivy), input validation, injection prevention, auth/session rules, secret handling via environment variables, and dependency auditing. Use when writing or reviewing authentication, authorization, input handling, crypto, file/network operations, or anything touching secrets, credentials, or user data."
chains_with:
  - code-hardener
  - api
metadata:
  version: 2.0.0
---

# Security — Trust Nothing, Validate Everything

Every input is guilty until proven innocent. Every secret comes from the environment — never source, never config files, never build args.

## Scan First — Concrete Commands

Run these before ANY manual review; findings anchor the conversation:

```bash
# Python SAST — known-bad patterns
bandit -r src/ -ll --exclude tests/

# Python dependency CVEs
pip-audit --strict

# Multi-language SAST with community rules
semgrep --config=p/ci --config=p/owasp-top-ten --error src/

# Secret leakage in history and working tree
trufflehog filesystem . --only-verified

# JS dependency CVEs
npm audit --audit-level=high        # or: pnpm audit --prod

# Container image CVEs
trivy image --exit-code 1 --severity HIGH,CRITICAL <image>

# Frontend dependency confusion / manifest sanity
npx lockfile-lint --path package-lock.json --validate-https
```

CI gates: `bandit -ll`, `pip-audit`, `npm audit --audit-level=high`, `trufflehog --only-verified`, `semgrep --error` must all exit 0 on main. New findings block merge; suppressions require an inline `# nosec`/`// nosemgrep` comment WITH a linked ticket.

## OWASP Top 10 (2021) — Checklist With Evidence

| # | Category | Check | Evidence / Command |
|---|---|---|---|
| A01 | Broken Access Control | Authz check on EVERY handler; object ownership verified server-side (no IDOR); deny-by-default | Grep for handlers missing authz middleware; test A accessing B's resource ID → expect 403/404 |
| A02 | Cryptographic Failures | Passwords hashed argon2id/bcrypt(cost≥12); TLS everywhere; no custom crypto; secrets from env | `grep -rnE 'md5\|sha1\|DES\|ECB' src/`; verify `password` never stored/logged plaintext |
| A03 | Injection | Parameterized queries only; no string-built SQL; `subprocess.run([...])` list args; context-aware output encoding | `semgrep --config=p/owasp-top-ten`; `grep -rnE 'f".*(SELECT\|INSERT\|UPDATE\|DELETE)' src/` |
| A04 | Insecure Design | Rate limits on auth/public endpoints; request size caps; abuse cases written before code | Load test auth endpoint; confirm 429 after threshold |
| A05 | Security Misconfiguration | Debug off in prod; CORS allowlist (not `*` with credentials); security headers set; defaults changed | `curl -sI <url>` → verify HSTS, CSP, X-Content-Type-Options, X-Frame-Options |
| A06 | Vulnerable Components | Lockfiles committed; audit clean; minimal deps | `pip-audit` / `npm audit` exit 0 |
| A07 | Auth Failures | Sessions: httpOnly + Secure + SameSite=Lax; lockout/backoff after N failures; MFA available; JWT short TTL + rotation | Inspect Set-Cookie flags; test 6 failed logins → backoff |
| A08 | Data Integrity | CI actions pinned by SHA; artifacts signed (cosign); deserialization of untrusted data forbidden | `grep -rn 'pickle.loads\|yaml.load(' src/` → must be `safe_load` |
| A09 | Logging Failures | Auth events, authz denials, input rejections logged with requestId; NO secrets/PII in logs | Grep log statements for `password\|token\|secret\|api_key` |
| A10 | SSRF | Outbound URLs from user input validated against allowlist; block link-local/metadata IPs (169.254.169.254); no open redirects | Review every `fetch`/`requests.get` with user-influenced URLs |

## Input Validation Rules

1. Validate at the boundary with a schema (zod / pydantic / Effect Schema) — types come FROM the schema, not beside it.
2. Allowlist, never denylist. Reject unknown fields (`strict()` / `extra="forbid"`).
3. Return ALL violations at once with 422; never echo raw input back in the error.
4. Canonicalize before validating (decode URL/unicode, normalize paths) — validation after canonicalization only.
5. Size limits at the edge: body ≤1MB default, upload allowlist by content sniffing (never trust `Content-Type`).

## Substitution Table — Banned → Required

| Banned | Required | Why |
|---|---|---|
| `os.system(f"...{user}")` | `subprocess.run([...], shell=False)` | Command injection |
| `eval()` / `exec()` on any input | Explicit parsing/dispatch dict | Arbitrary code execution |
| f-string SQL | Parameterized query / ORM | SQL injection |
| `pickle.loads(untrusted)` | JSON / msgpack | RCE via deserialization |
| `yaml.load(data)` | `yaml.safe_load(data)` | Arbitrary object construction |
| `assert` for validation (prod) | Explicit `if/raise` | `-O` strips asserts |
| `innerHTML = userInput` | `textContent` | XSS |
| `Math.random()` for tokens | `crypto.getRandomValues()` / `secrets.token_urlsafe()` | Predictable values |
| `md5`/`sha1` for passwords | argon2id / bcrypt | Fast hashes are crackable |
| Secrets in source/`.env` committed | Env vars from secret manager | Leakage via git history |
| `document.cookie` reads for auth | httpOnly cookie server-verified | XSS token theft |
| `target="_blank"` without `rel="noopener"` | add `rel="noopener noreferrer"` | Tab-nabbing |

## Secrets — Environment Only

```bash
# Local dev: .env (gitignored) loaded by app boot
export API_KEY="$(op read op://vault/api/key)"   # or your secret manager CLI
# Never: git add .env ; never echo secrets into logs or CI artifacts
```

- Boot-time validation: required env vars checked at startup, app refuses to start with a clear message naming the missing var (not its value).
- Found a secret in history? Rotate it FIRST, then rewrite history (`git filter-repo`). Rotation is the fix; history rewrite is cleanup.
- Scan pre-commit: `trufflehog filesystem . --only-verified` in CI blocks at merge.

## Failure Modes

| Symptom | Root cause | Fix |
|---|---|---|
| User A sees user B's data | IDOR: object fetched by ID without ownership check | Authz check on every object access; test with two accounts in CI |
| Scanner floods you with noise | Scanning without baseline/severity gates | `-ll` for bandit, `--severity HIGH,CRITICAL` for trivy; triage once, then gate |
| XSS despite "React escaping it" | `dangerouslySetInnerHTML` / markdown rendered raw | Sanitize with DOMPurify; grep for the escape hatches |
| CORS errors in prod | Wildcard origin with credentials (browsers reject) | Explicit origin allowlist from env config |
| JWT accepted after logout | No revocation story | Short TTL (≤15 min) + refresh rotation + denylist on logout |
| Secret leaked via CI log | `set -x` / echo of masked var / artifact dump | Mask in workflow; audit artifacts; rotate key |
| SSRF via webhook URLs | User-supplied URL fetched server-side | Scheme+host allowlist; resolve DNS and block private/link-local ranges |
| Dependency attack via typosquat | Unpinned/unverified packages | Lockfile + `lockfile-lint` + provenance check for new deps |

## Verification

```bash
bandit -r src/ -ll --exclude tests/ ; echo "bandit: $?"
pip-audit --strict ; echo "pip-audit: $?"
semgrep --config=p/owasp-top-ten --error src/ ; echo "semgrep: $?"
trufflehog filesystem . --only-verified ; echo "trufflehog: $?"
npm audit --audit-level=high ; echo "npm-audit: $?"
curl -sI https://yourapp.example.com | grep -iE 'strict-transport|content-security|x-content-type'
```

All exit 0 = baseline green. Any finding: classify → fix or ticket-linked suppress → re-run.

Deep dives: `references/security-hardening.md` — auth middleware, CSRF defense, CSP policy, SSRF guard, secure headers config.
