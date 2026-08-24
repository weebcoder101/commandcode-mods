import type { ModApi } from "@commandcode/harness"

// anon-proxy mod - auto-starts the reversible anonymization proxy on
// 127.0.0.1:21331 -> keepalive :20129. Chain:
//   CLI -> :21331 (mask/unmask) -> :20129 (keepalive) -> :20128 (omniroute)
// EADDRINUSE-tolerant: if an instance already listens (manual nohup or
// another session), this one logs and yields - first binder serves.
import { spawn } from "node:child_process"
import http from "node:http"

export default function (cmd: ModApi) {
  const PORT = 21_331
  const probe = http.get(`http://127.0.0.1:${PORT}/healthz`, { timeout: 1500 }, (res) => {
    res.resume()
    console.log(`[anon-proxy] already serving on :${PORT} (upstream healthy: ${res.statusCode === 200})`)
  })
  probe.on("timeout", () => probe.destroy())
  probe.on("error", () => {
    // Nothing listening -> spawn detached persistent server.
    const child = spawn(
      process.execPath,
      [`${process.env.HOME}/.commandcode/anon-proxy.mjs`],
      {
        env: {
          ...process.env,
          ANON_PORT: String(PORT),
          ANON_UPSTREAM: "http://127.0.0.1:20129",
          ANON_MAP: `${process.env.HOME}/.commandcode/anon-proxy-map.json`,
        },
        detached: true,
        stdio: ["ignore", "ignore", "ignore"],
      },
    )
    child.unref()
    console.log(`[anon-proxy] spawned detached server pid=${child.pid} on :${PORT}`)
  })

  cmd.addCommand({
    name: "anon",
    description: "Anonymization proxy stats (mappings, masked, reversed)",
    handler: () => {
      return new Promise((resolve) => {
        http
          .get(`http://127.0.0.1:${PORT}/healthz`, { timeout: 2000 }, (res) => {
            let b = ""
            res.on("data", (c) => (b += c))
            res.on("end", () => {
              try {
                const s = JSON.parse(b)
                resolve({
                  title: "anon-proxy",
                  lines: [
                    `:${PORT} -> ${s.upstream} · mappings: ${s.mappings}`,
                    `masked-out: ${s.masked} · reversed-in: ${s.reversed} · requests: ${s.requests}`,
                  ],
                })
              } catch {
                resolve({ title: "anon-proxy", lines: ["healthz returned non-JSON"] })
              }
            })
          })
          .on("error", () =>
            resolve({ title: "anon-proxy", lines: [`DOWN - nothing on :${PORT}`] }),
          )
      })
    },
  })
}
