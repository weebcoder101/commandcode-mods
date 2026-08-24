# Worked Comparison Example

Question: "Which HTTP client should our Python 3.12 service use for calling third-party APIs - requests or httpx?" Done test: a recommendation with cited evidence per criterion.

## Criteria table (filled from primary sources)

| Criterion | requests | httpx | Evidence |
|-----------|----------|-------|----------|
| Maintenance | Stable, mature, slow-moving | Active, frequent releases | changelogs via web_fetch (accessed 2026-XX-XX) |
| async support | None (sync only) | Sync + async same API | httpx docs (fetched) |
| Connection pooling / timeouts | Yes; timeout optional | Yes; **timeout defaults to 5 s** | both API references |
| Type stubs | Community stubs | Ships typed API | package metadata |
| Ecosystem fit | Ubiquitous, most examples assume it | Native pytest integration via respx/mock transports | docs |
| Removal cost if swapped later | High (widely threaded through code) | Same | inference from call-site grep |

## Synthesis

**Answer**: httpx, unless the codebase is already requests-standardized.
**Evidence**: default timeouts close the footgun class of hung calls (httpx docs); async path available without a second client (httpx docs); requests remains fine for sync-only scripts.
**Confidence**: high - two primary sources (both projects' official docs) agree on capabilities; no contradictions found.
**Gaps**: perf benchmarks not compared (not decision-relevant at our volumes); would matter if we exceed 10k rps.

Copy the shape: criteria fixed BEFORE looking at sources, one evidence column, confidence + gaps stated explicitly.
