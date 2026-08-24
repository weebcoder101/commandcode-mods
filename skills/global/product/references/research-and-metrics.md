# Research Methods & Metric Trees (product skill depth)

## When to interview vs instrument
| You have... | Do this |
|-------------|---------|
| No users yet | 5 problem interviews (past behavior only, no "would you") |
| Users, no telemetry | Instrument funnel first; interviews second |
| Telemetry, unclear why | Session replay + 3 churned-user interviews |
| Both | Stop researching; run the cheapest experiment that tests the hypothesis |

## Problem interview guide (30 min)
1. Last time you did <task>, walk me through it step by step. (past tense only)
2. What was the most annoying part? What did you do about it?
3. Have you paid for/built anything to fix this? (willingness-to-pay signal)
4. If that tool vanished tomorrow, what happens? (workaround strength)

Ban phrases: "would you use", "do you like", any future-tense product pitch.

## Metric tree
North Star = the single metric capturing delivered value (e.g., completed <core action>/week).
Break into input metrics; assign one owner per input.

| Layer | Example | Moves via |
|-------|---------|-----------|
| North Star | weekly completed exports | inputs below |
| Input | # users reaching export step | activation UX |
| Input | export success rate | reliability work |
| Input | time-to-first-export | onboarding |

Guardrail metrics (must not degrade): error rate, p95 latency, support tickets/1k users.

## Experiment sizing
- Minimum detectable effect: n ≈ 16·p(1−p)/(MDE%)² per arm (rough).
- Under ~100 conversions/arm expected → don't A/B; ship behind a flag and compare cohorts over 2 weeks.
- Always pre-register the metric and the stop date; post-hoc metric switching invalidates the test.
