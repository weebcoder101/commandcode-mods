---
name: customize-opencode
description: "Customize Command Code (CMDC) itself: personal mods in ~/.commandcode/mods/, settings in ~/.commandcode/config.json, and BYOK providers in ~/.commandcode/providers.json. Use when the user says 'add a mod', 'customize command code', 'change settings', 'add a provider', 'BYOK', 'custom model', 'hook', or wants to extend/patch CMDC behavior."
chains_with:
  - debugging
  - model-router
metadata:
  version: 2.0.0
---

# Customize Command Code (CMDC)

Three surfaces. Change ONE per cycle, verify, then move on.

| Surface | File/Dir | Loaded when | Hot-swap |
|---------|----------|-------------|----------|
| Personal mods | `~/.commandcode/mods/*.ts` | jiti compiles TS at load — no build step | `/reload` |
| Settings | `~/.commandcode/config.json` | startup | `/reload` |
| Providers (BYOK) | `~/.commandcode/providers.json` | startup | `/reload` |

## 1. Mods

Contract: each mod is a **default-exported factory** receiving the mod API:

```ts
// ~/.commandcode/mods/my-mod.ts
export default (cmd: ModApi) => {
  // register hooks/tools via the ModApi methods your CMDC version exposes;
  // check an existing working mod or the ModApi type for available calls
};
```

Rules:
- Default export only. A named export is silently treated as "not a mod".
- TypeScript is compiled by jiti on import — never run a build step, never commit `.js` artifacts.
- Keep mods side-effect-free at module top level; all work inside the factory.

### Verify loop (mandatory after every change)

```bash
# 1. Smoke-test the mod standalone: expect a normal reply and NO mod errors
cmd --mod ./my-mod.ts -p "reply ok"

# 2. Registry check: expect your mod listed with ZERO warnings
cmd mods list
```

Then `/reload` inside the running session to hot-swap. If either check fails, fix before touching anything else.

### Failure modes

| Symptom | Cause | Fix |
|---------|-------|-----|
| `--mod` prints TS/syntax error | bad types or syntax | fix error shown; jiti reports file+line |
| mod missing from `mods list` | named export instead of default | `export default (cmd: ModApi) => {...}` |
| warning in `mods list` | factory threw at registration | wrap init; log inside factory, don't throw |
| change has no effect in session | session holds old module | `/reload`; if still stale, restart process |
| works via `--mod`, fails in session | relative path/cwd assumptions | resolve paths from `$HOME`, not cwd |

## 2. Settings (`~/.commandcode/config.json`)

Process: read file → change exactly one key → validate JSON parses → `/reload` → re-run the task that motivated the change.

```bash
python3 -m json.tool ~/.commandcode/config.json   # parse check before AND after edit
cp ~/.commandcode/config.json ~/.commandcode/config.json.bak
```

Never delete keys you didn't add. Preserve unknown fields — forward compatibility depends on it.

## 3. Providers (`~/.commandcode/providers.json`) — BYOK

Schema: `provider.<id>` per entry.

```json
{
  "provider": {
    "my-provider": {
      "name": "My Provider",
      "baseURL": "https://api.example.com/v1",
      "apiKey": "$MY_API_KEY",
      "models": {
        "model-id-a": {
          "contextWindow": 200000,
          "maxOutput": 8192,
          "reasoningEfforts": ["low", "medium", "high"],
          "cost": { "input": 3, "output": 15 }
        }
      }
    }
  }
}
```

`apiKey` forms:

| Value | Behavior |
|-------|----------|
| `"$ENV_VAR"` | read from environment at load; unset var ⇒ provider unusable |
| `"!command"` | run shell command, stdout is the key (password managers, `!op read ...`) |
| `false` | no auth header — local/proxy servers only |

Model fields: `contextWindow` (tokens), `maxOutput` (tokens), `reasoningEfforts` (allowed levels), `cost` (per 1M input/output). Omitting `contextWindow` breaks any budget-based routing downstream — always set it.

### Provider failure modes

| Symptom | Cause | Fix |
|---------|-------|-----|
| provider ignored | JSON invalid | `python3 -m json.tool` on the file; fix parse error |
| auth 401 | `$ENV_VAR` unset in the shell that launched CMDC | export it there; `!command` must exit 0 with key on stdout only |
| model not selectable | id missing from `models` map | add entry with full field set |
| requests hit wrong endpoint | `baseURL` missing version path | match provider docs exactly (e.g. include `/v1`) |

## Safety rules

1. Back up before editing any of the three surfaces; keep `~/.commandcode` in git if possible.
2. One change per verify cycle — two changes make failures undiagnosable.
3. After ANY edit: `cmd --mod` (if mod) → `cmd mods list` → `/reload`.
4. Rollback = restore backup + `/reload`. Confirm rollback with `cmd mods list` again.
