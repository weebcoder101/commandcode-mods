---
name: product
description: "Product-thinking protocol: turn a vague request into a user→problem→solution→metric chain, then prioritize with RICE and write shippable specs. Use when the user says 'should we build', 'prioritize', 'roadmap', 'feature request', 'user story', 'MVP', 'spec', or asks whether/how to scope a feature, pick between options, or justify a product decision."
chains_with:
  - planning
  - communication
metadata:
  version: 2.0.0
---

# Product Thinking Protocol

Every product claim must survive the chain **USER → PROBLEM → SOLUTION → METRIC**.
A link you cannot state is a guess. Write guesses down as hypotheses with kill criteria — never as facts.

## 1. The Chain (run before writing any code)

| Link | Question | Must produce | Reject if |
|------|----------|--------------|-----------|
| USER | Who exactly changes their behavior? | One named persona + frequency ("support agent, 20 tickets/day") | "everyone" / "developers" / no segment |
| PROBLEM | What do they do today, and what does it cost? | Current workaround + cost in time/money/errors | No evidence anyone works around it |
| SOLUTION | Smallest change that removes the cost? | Flow the persona can complete unaided | Solution needs training or >3 new steps |
| METRIC | How do we know it worked in 30 days? | One primary metric + baseline + target | Metric can't move within 30 days |

**Rules**
- One chain per feature. Two audiences = two chains; pick one for v1.
- State the top risk as a falsifiable hypothesis: "We believe <SOLUTION> will move <METRIC> because <reason>. We'll know in <timeframe>."
- Define the kill criterion up front: if <METRIC> doesn't improve ≥X% by <date>, cut the feature.

## 2. Prioritization (RICE)

Score every candidate 1–10 per factor; RICE = (R×I×C)/E. Rank, don't debate.

| Factor | Meaning | Score anchors |
|--------|---------|---------------|
| Reach | users/quarter affected | 10=all users · 7=primary persona · 4=one segment · 1=<5% |
| Impact | on each user's goal | 3=massive · 2=high · 1=medium · 0.5=low · 0.25=minimal |
| Confidence | in R+I estimates | 100%=quant data · 80%=user evidence · 50%=opinion |
| Effort | person-weeks | use raw estimate |

Decision rules:
- Effort ≥ 4 weeks → decompose before ranking; rank only shippable slices.
- Ties broken by: lower effort > higher confidence > newer learning value.
- Anything scoring 0 on Impact is not a feature — delete it from the list.

Worked example:

| Feature | R | I | C | E(wk) | RICE | Verdict |
|---------|---|---|---|-------|------|---------|
| Bulk export CSV | 4 | 1 | 0.8 | 2 | 1.6 | ship now |
| Real-time collab | 7 | 3 | 0.5 | 12 | 0.88 | decompose first |
| Dark mode | 9 | 0.25 | 1.0 | 1 | 2.25 | backlog filler |

## 3. Spec Template (copy verbatim)

```markdown
## Feature: <name>
**Chain**: USER <persona/frequency> → PROBLEM <cost today> → SOLUTION <flow> → METRIC <baseline→target>

### Acceptance Criteria
- [ ] AC-<n>: Given <precondition>, when <action>, then <observable result>  (each independently testable)

### Scope
- In v1: <minimum that moves METRIC>
- Out of scope: <explicitly listed; "later" without a date = out>

### Data & API deltas
- Model fields / API endpoints changed, added, deprecated

### Failure modes table
| Failure | Detection | User-facing behavior | Recovery |
|---------|-----------|---------------------|----------|
| input invalid | validation | inline error, no state change | fix input |
| dependency down | timeout 5s | cached/degraded view | retry w/ backoff |

### Rollout & kill plan
- Flag name, % ramp schedule, metric dashboard, kill criterion + owner
```

## 4. Scoping Decisions

| Situation | Call |
|-----------|------|
| Metric has no baseline yet | Instrument FIRST; feature waits one cycle |
| Two features share a bottleneck | Sequence them; parallel work doubles integration cost |
| Request lacks a USER link | Return it to requester with the chain template — don't guess |
| Effort estimate > 4 weeks | Slice to something shippable ≤ 2 weeks |
| "Small" ask with no metric | Cost it honestly; if RICE ranks below current queue top, say no with numbers |

## 5. Review Gate

Before approving a spec, verify:
- [ ] Chain links all four steps; no link reads as a guess
- [ ] Every AC maps to the METRIC (or blocks a failure mode)
- [ ] Out-of-scope list is non-empty
- [ ] Kill criterion names a metric threshold and a date
- [ ] Total v1 effort fits one slice ≤ 2 weeks

Depth on research methods, interview guides, and metric trees: `references/research-and-metrics.md`.
