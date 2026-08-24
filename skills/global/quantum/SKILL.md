---
name: quantum
description: "Quantum computing POC standards: QAE, IQAE, QAOA and VQE circuit design, simulator benchmarking against classical baselines, and honest reporting of simulator-only results. Use when designing quantum circuits, benchmarking AerSimulator runs, writing quantum results summaries, or evaluating quantum advantage claims."
chains_with:
  - quantum-smart
  - performance
  - data
metadata:
  version: "2.0"
---

# Quantum POC Skill — Honest Simulation, Clear Caveats

## Mandate

Every quantum result MUST be labeled simulator-only. No claim of quantum advantage without fault-tolerant-hardware evidence. The simulator validates algorithm correctness, not runtime superiority.

## Core Truths (embed in every output)

1. **Simulator only** — all results come from classical CPU simulation (`AerSimulator`).
2. **No demonstrated advantage** — quadratic speedups are theoretical; they require fault-tolerant hardware.
3. **Small scale** — circuits are limited by classical simulation cost (statevector grows 2^n; ~30 qubits is the practical ceiling).
4. **Noise-free** — simulated circuits assume perfect gates and zero decoherence unless a noise model is explicitly attached.

## Algorithm Selection

| Algorithm | Purpose | Speedup | Provable? | Hardware needed | Use when |
|-----------|---------|---------|-----------|-----------------|----------|
| **QAE** | amplitude estimation (e.g., tail probability P(X ≤ q)) | Quadratic: O(1/ε) vs O(1/ε²) classical | YES (Brassard et al. 2002) | Fault-tolerant, ~1,000+ logical qubits | rigorous estimate needed, deep circuits acceptable |
| **IQAE** | same, shallower circuits | Near-quadratic O(log(1/ε)/ε) | YES | Fewer qubits, no controlled-Grover chains | depth budget tight |
| **QAOA** | combinatorial optimization (QUBO/MaxCut) | NONE proven — heuristic | no | NISQ-plausible but noisy | exploratory POC only |
| **VQE** | ground-state energy | NONE proven — heuristic | no | NISQ-plausible | chemistry/materials POC |

Decision rule: if a classical method answers the question in <1 s at the required precision, the quantum path is a research exhibit, not a solution. Say so in the output.

## Circuit Design Rules

- Minimize depth before qubit count — depth dominates simulator runtime and (later) decoherence error.
- Prefer IQAE over plain QAE unless you specifically need the rigorous ε-bound of the original algorithm.
- Budget state qubits explicitly: n qubits = 2^n amplitude bins. 6 qubits = 64 bins; document why that resolution suffices.
- Measure in the computational basis unless a Pauli-basis measurement is required; use `measure_all()` so classical registers are never empty.
- For VQE: `SparsePauliOp` groups by commuting terms; shot count ≥ 4096 per energy evaluation or gradients are noise.

## Benchmark Protocol

```bash
# Synthetic data — reproducible, no dataset dependency
printf "review this QAOA circuit for noise-aware transpilation" > /tmp/qprompt.txt && python3 scripts/run.py --prompt-file /tmp/qprompt.txt

# Real data
printf "analyze this VQE ansatz for parameter-shift gradients" > /tmp/qprompt.txt && python3 scripts/run.py --prompt-file /tmp/qprompt.txt
```

Every benchmark output carries `simulator_only: true` at every level and a top-level disclaimer string. Schema (generic — adapt field names to your package):

```json
{
  "metadata": {
    "problem": "amplitude_estimation",
    "inputs": ["series_a", "series_b"],
    "simulator_only": true
  },
  "classical_baseline": {
    "estimate": 0.0381,
    "method": "monte_carlo",
    "n_samples": 100000,
    "runtime_seconds": 1.42
  },
  "quantum_qae": {
    "estimate": 0.0381,
    "runtime_seconds": 8.87,
    "circuit_qubits": 17,
    "circuit_depth": 34,
    "shots": 4096,
    "simulator_only": true
  },
  "distribution_distance": {"wasserstein": 0.0001},
  "disclaimer": "All quantum results are from classical simulation (AerSimulator). No quantum hardware was used. Speedups cited are theoretical and require fault-tolerant hardware."
}
```

## Reporting Standards

### Do say
- "Theoretical quadratic speedup for amplitude estimation"
- "Simulator validates algorithm correctness"
- "Wasserstein distance = 0.0001 — distributions match the classical baseline"
- "Pipeline ready to retarget fault-tolerant hardware"
- "Circuit compiles at 17 qubits, depth 34"

### Don't say
- "Quantum advantage demonstrated"
- "Faster than classical" (simulator runtime comparison measures simulator overhead, not physics)
- "We ran on quantum hardware"
- "Production-ready quantum engine"
- "Beats classical models at [anything]"

## Known Caveats

- Statevector simulation cost doubles per qubit; >30 qubits is out of reach without tensor-network or stabilizer backends.
- QAOA/VQE are heuristics: no convergence guarantee, results depend on optimizer (COBYLA/SPSA) and ansatz.
- Shot noise: estimates from finite shots carry sampling error — always report shot count.
- Simulator runtime says nothing about QPU runtime; gate times and error rates dominate on hardware.

Depth pushed to:
- [references/algorithms.md](references/algorithms.md) — QAE/IQAE/QAOA/VQE mechanics, resource estimation worked example, Aer backend selection, noise-model recipe.
- [references/benchmarking.md](references/benchmarking.md) — full benchmark harness code, statistical comparison against the classical baseline, reporting templates, failure modes.
