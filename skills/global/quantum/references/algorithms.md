# Quantum Algorithms Reference

## QAE — Quantum Amplitude Estimation

Estimates an amplitude a = sin²(θ) from which the target probability a = P(X ≤ q) follows. Circuit: state preparation A, Grover operator Q = A S₀ A† S_χ, then quantum phase estimation on the eigenphase.

- **Precision**: ε in amplitude needs O(1/ε) oracle calls (classical MC needs O(1/ε²)).
- **Qubit budget**: n_state qubits for the register + m evaluation qubits; precision ≈ 2^(-m).
- **Worked sizing**: 6 state qubits (64 bins) + 8 evaluation qubits → resolution ~0.4% in probability, 14 qubits total — comfortably simulable.

```python
from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator
import numpy as np

# Minimal sanity circuit: prepare |1> with probability p via one rotation,
# estimate by sampling — the classical baseline you must beat or match.
p = 0.25
qc = QuantumCircuit(1)
qc.ry(2 * np.arcsin(np.sqrt(p)), 0)
qc.measure_all()
counts = AerSimulator().run(qc, shots=100_000).result().get_counts()
est = counts.get("1", 0) / 100_000
print(f"sampled p={est:.4f} vs true {p}")
```

## IQAE — Iterative Amplitude Estimation

Same estimand, no QPE chain: runs controlled-power circuits with adaptively chosen powers k, inferring θ from likelihood ratios. Depth stays O(k_max) instead of O(sum of powers) — usually the right default when depth is the constraint.

## QAOA

Encode the objective as a cost Hamiltonian C (Ising/QUBO), alternate e^{−iγC} and mixer e^{−iβXᵢ}, optimize (γ, β) classically. Rules:

- p layers ≥ 2 before believing any quality claim; report p with every result.
- Map your problem to Ising with `qiskit_optimization` converters rather than hand-rolled Pauli strings.
- Warm-start from a classical heuristic solution when available; random starts waste shots.

## VQE

Ansatz U(θ), measure ⟨H⟩ = Σ c_i ⟨P_i⟩, minimize over θ with COBYLA or SPSA.

```python
from qiskit.quantum_info import SparsePauliOp
from qiskit.circuit.library import efficient_su2
from scipy.optimize import minimize
import numpy as np

H = SparsePauliOp.from_list([("ZI", -1.0), ("IZ", -1.0), ("ZZ", -0.5)])
ansatz = efficient_su2(2, reps=2)          # function form; the EfficientSU2 class is deprecated since 2.1

def energy(params: np.ndarray) -> float:
    qc = ansatz.assign_parameters(params).decompose()   # decompose() is REQUIRED before Aer
    qc.measure_all()
    counts = AerSimulator().run(qc, shots=4096).result().get_counts()
    # expectation from counts; SparsePauliOp coefficients are complex — use .real
    ...
    return float(expectation)

result = minimize(energy, np.random.uniform(0, 2 * np.pi, ansatz.num_parameters), method="COBYLA")
```

## Resource estimation worked example

Claim to check: "QAE at ε=10⁻⁴ on a 3-variable discretized problem."

| Quantity | Formula | Value |
|----------|---------|-------|
| State qubits | ceil(log2(bins)) per variable | 2×3 = 6 |
| Evaluation qubits | log2(1/ε) | ~13 |
| Total logical qubits | sum | ~19 |
| Oracle calls | O(1/ε) | ~10⁴ |
| Fault-tolerant? | T-count / surface-code overhead | far beyond NISQ |

Conclusion template: "Simulable today (~19 qubits); useful runtime requires fault-tolerant hardware."

## Aer backend selection

| Backend | When |
|---------|------|
| `AerSimulator(method="automatic")` | default; picks sensibly |
| `method="statevector"` | pure states, ≤30 qubits, need exact probabilities |
| `method="density_matrix"` | noise models attached, ≤14 qubits |
| `method="matrix_product_state"` | entanglement-limited circuits at larger width |
| `method="stabilizer"` | Clifford-only circuits — huge widths OK |

## Noise-model recipe

```python
from qiskit_aer.noise import NoiseModel, depolarizing_error

noise = NoiseModel()
noise.add_all_qubit_quantum_error(depolarizing_error(5e-4, 1), ["rz", "sx", "x"])
noise.add_all_qubit_quantum_error(depolarizing_error(5e-3, 2), ["cx"])
sim = AerSimulator(noise_model=noise)   # now results are noisy — say so in output
```

Report both noiseless and noisy numbers side by side; never present only the noisy run as "hardware-like".
