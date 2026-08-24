# Quantum Benchmarking Reference

## Harness skeleton (generic)

```python
"""Benchmark a quantum estimator against its classical baseline."""
import json
import time
from dataclasses import dataclass

import numpy as np


@dataclass
class BenchmarkResult:
    method: str
    estimate: float
    runtime_seconds: float
    simulator_only: bool = True
    extra: dict[str, object] | None = None


def time_call(fn, *args, **kwargs) -> tuple[object, float]:
    t0 = time.perf_counter()
    out = fn(*args, **kwargs)
    return out, time.perf_counter() - t0


def run_benchmark(problem_input: np.ndarray, shots: int = 4096) -> dict[str, object]:
    classical, t_c = time_call(classical_estimate, problem_input)
    quantum, t_q = time_call(quantum_estimate, problem_input, shots=shots)

    return {
        "metadata": {"problem": "amplitude_estimation", "simulator_only": True},
        "classical_baseline": {
            "estimate": classical, "runtime_seconds": round(t_c, 4),
            "n_samples": 100_000,
        },
        "quantum_simulator": {
            "estimate": quantum, "runtime_seconds": round(t_q, 4),
            "shots": shots, "simulator_only": True,
        },
        "absolute_error": abs(quantum - classical),
        "disclaimer": (
            "All quantum results are from classical simulation (AerSimulator). "
            "No quantum hardware was used. Runtime comparisons reflect simulator "
            "overhead, not device physics."
        ),
    }


if __name__ == "__main__":
    rng = np.random.default_rng(42)
    print(json.dumps(run_benchmark(rng.normal(size=10_000)), indent=2))
```

## Comparing distributions honestly

When the deliverable is a distribution (not a scalar), compare with Wasserstein distance plus a Q-Q plot:

```python
from scipy import stats

w_dist = stats.wasserstein_distance(classical_samples, quantum_samples)
```

Report thresholds up front, e.g.: W < 0.001 "distributions indistinguishable at this resolution"; W > 0.01 "investigate binning or shot count before claiming agreement".

## Shot-count discipline

| Shots | Relative error (1σ) on probability ~0.05 |
|-------|------------------------------------------|
| 1,024 | ~0.7% |
| 4,096 | ~0.35% |
| 65,536 | ~0.09% |

Rule: shot noise must be below the effect you claim to resolve. State shots next to every estimated probability.

## Reporting templates

### Executive summary line
> "QAE on the simulator reproduces the classical Monte-Carlo estimate within 0.01% (Wasserstein 0.0001) using 17 qubits at depth 34. All results are simulator-only; the quadratic speedup is theoretical and requires fault-tolerant hardware."

### Results table columns
`method · estimate · 95% CI · runtime_s · qubits · depth · shots · simulator_only`

## Failure modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| `AerError: unknown instruction` | parametrized ansatz not decomposed | `.decompose()` before `AerSimulator.run` |
| Estimates drift between runs | no seed / too few shots | fix `seed_simulator`, raise shots until stable |
| Quantum estimate biased high near 0/1 | amplitude estimation boundary effects | use IQAE or widen evaluation register |
| Runtime comparison favors classical | that is expected on CPU simulation | never report wall-clock as advantage; report resource counts |
| Circuit won't simulate past ~30 qubits | statevector memory 2^n complex floats | switch to MPS/stabilizer method or shrink register |
| Optimizer returns different energies each run | stochastic objective from finite shots | fixed-seed objective, more shots, or SPSA which tolerates noise |
