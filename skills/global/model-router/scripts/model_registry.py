#!/usr/bin/env python3
"""
Model Registry — real model catalog for task-based routing.

Ids are verbatim from the Command Code model catalog (docs/reference/cli/models).
Prices are advertised $/1M tokens; tier derives from price class:
  1 = fast/cheap, 2 = balanced, 3 = flagship.

Sync rule: when the catalog changes, update entries here. Never invent an id —
an unknown id fails at request time, which is worse than a smaller honest list.
"""

from dataclasses import dataclass, field
from enum import Enum


class ModelCategory(Enum):
    """Model capability categories."""
    CODE = "code"
    SECURITY = "security"
    DATA = "data"
    DOCUMENT = "document"
    OPERATIONS = "operations"
    GENERAL = "general"
    PRODUCT = "product"
    COMMUNICATION = "communication"


class ExecutionMode(Enum):
    """How a model executes in a chain."""
    SEQUENTIAL = "sequential"
    PARALLEL = "parallel"
    FALLBACK = "fallback"
    OPTIONAL = "optional"


@dataclass
class ModelInfo:
    """Model metadata."""
    id: str
    name: str
    category: ModelCategory
    description: str
    best_for: list[str]
    skill_affinity: list[str]
    tier: int  # 1=fast/cheap, 2=balanced, 3=powerful/expensive
    cost_in: float = 0.0   # $/1M input tokens (advertised)
    cost_out: float = 0.0  # $/1M output tokens
    can_chain_with: list[str] = field(default_factory=list)
    execution_mode: ExecutionMode = ExecutionMode.SEQUENTIAL
    decomposes_to: list[str] = field(default_factory=list)
    input_categories: list[ModelCategory] = field(default_factory=list)
    output_categories: list[ModelCategory] = field(default_factory=list)


# ---------------------------------------------------------------------------
# REAL CATALOG — ids verbatim from Command Code models reference
# ---------------------------------------------------------------------------

MODELS: dict[str, ModelInfo] = {
    # --- Anthropic ---
    "claude-fable-5": ModelInfo(
        id="claude-fable-5", name="Claude Fable 5", category=ModelCategory.GENERAL,
        description="Most capable demanding-reasoning model; long-horizon agents.",
        best_for=["hard reasoning", "architecture decisions", "novel design"],
        skill_affinity=["neuro", "code-hardener", "architecture"], tier=3,
        cost_in=10.0, cost_out=50.0,
        can_chain_with=["claude-haiku-4-5-20251001"]),
    "claude-opus-5": ModelInfo(
        id="claude-opus-5", name="Claude Opus 5", category=ModelCategory.CODE,
        description="Most intelligent Opus for agents and coding.",
        best_for=["complex implementation", "multi-file refactors", "code review"],
        skill_affinity=["code-hardener", "debugging", "refactoring"], tier=3,
        cost_in=5.0, cost_out=25.0,
        can_chain_with=["claude-haiku-4-5-20251001"]),
    "claude-sonnet-5": ModelInfo(
        id="claude-sonnet-5", name="Claude Sonnet 5", category=ModelCategory.CODE,
        description="Best speed/intelligence balance; the recommended default.",
        best_for=["everyday coding", "feature work", "general reasoning"],
        skill_affinity=["planning", "testing", "api"], tier=2,
        cost_in=2.0, cost_out=10.0,
        can_chain_with=["claude-haiku-4-5-20251001", "claude-opus-5"]),
    "claude-haiku-4-5-20251001": ModelInfo(
        id="claude-haiku-4-5-20251001", name="Claude Haiku 4.5", category=ModelCategory.GENERAL,
        description="Fastest and most compact; quick tasks and high volume.",
        best_for=["lint fixes", "simple edits", "bulk classification"],
        skill_affinity=["lint-fixer", "token-predictor"], tier=1,
        cost_in=1.0, cost_out=5.0,
        execution_mode=ExecutionMode.FALLBACK),

    # --- OpenAI ---
    "gpt-5.6-sol": ModelInfo(
        id="gpt-5.6-sol", name="GPT-5.6 Sol", category=ModelCategory.GENERAL,
        description="Frontier model for complex professional work.",
        best_for=["complex analysis", "long documents", "planning"],
        skill_affinity=["research", "planning", "architecture"], tier=3,
        cost_in=5.0, cost_out=30.0),
    "gpt-5.6-terra": ModelInfo(
        id="gpt-5.6-terra", name="GPT-5.6 Terra", category=ModelCategory.CODE,
        description="Balances intelligence and cost.",
        best_for=["feature implementation", "code review", "testing"],
        skill_affinity=["testing", "debugging"], tier=2,
        cost_in=2.0, cost_out=12.0),
    "gpt-5.6-luna": ModelInfo(
        id="gpt-5.6-luna", name="GPT-5.6 Luna", category=ModelCategory.GENERAL,
        description="Optimized for cost-sensitive workloads.",
        best_for=["summaries", "simple transformations", "high-volume tasks"],
        skill_affinity=["token-predictor", "communication"], tier=1,
        cost_in=0.2, cost_out=1.2,
        execution_mode=ExecutionMode.FALLBACK),
    "gpt-5.3-codex": ModelInfo(
        id="gpt-5.3-codex", name="GPT-5.3 Codex", category=ModelCategory.CODE,
        description="Frontier coding model.",
        best_for=["code generation", "refactoring", "bug fixing"],
        skill_affinity=["refactoring", "debugging", "testing"], tier=2,
        cost_in=2.0, cost_out=8.0),
    "gpt-5.4-mini": ModelInfo(
        id="gpt-5.4-mini", name="GPT-5.4 Mini", category=ModelCategory.CODE,
        description="Fast, cost-effective everyday tasks.",
        best_for=["quick edits", "small scripts", "doc updates"],
        skill_affinity=["lint-fixer"], tier=1,
        cost_in=0.75, cost_out=4.5,
        execution_mode=ExecutionMode.FALLBACK),

    # --- Open source / multi-provider ---
    "deepseek/deepseek-v4-pro": ModelInfo(
        id="deepseek/deepseek-v4-pro", name="DeepSeek V4 Pro", category=ModelCategory.GENERAL,
        description="Hybrid-attention long-context reasoning, 1M window.",
        best_for=["long-context analysis", "reasoning on a budget"],
        skill_affinity=["research", "data"], tier=1,
        cost_in=0.66, cost_out=1.98),
    "deepseek/deepseek-v4-flash": ModelInfo(
        id="deepseek/deepseek-v4-flash", name="DeepSeek V4 Flash", category=ModelCategory.GENERAL,
        description="Fast hybrid-attention reasoning, very cheap.",
        best_for=["bulk analysis", "classification", "drafting"],
        skill_affinity=["token-predictor"], tier=1,
        cost_in=0.22, cost_out=0.66,
        execution_mode=ExecutionMode.FALLBACK),
    "moonshotai/Kimi-K3": ModelInfo(
        id="moonshotai/Kimi-K3", name="Kimi K3", category=ModelCategory.DOCUMENT,
        description="Long-horizon coding and knowledge work, 1M context.",
        best_for=["whole-repo analysis", "documentation passes"],
        skill_affinity=["onboarding", "research"], tier=2,
        cost_in=3.0, cost_out=15.0),
    "zai-org/GLM-5.3": ModelInfo(
        id="zai-org/GLM-5.3", name="GLM-5.3", category=ModelCategory.CODE,
        description="Frontier coding with emergent cyber capabilities, 1M context.",
        best_for=["agentic coding", "long-horizon tasks"],
        skill_affinity=["devops", "debugging"], tier=2,
        cost_in=1.4, cost_out=4.4),
    "Qwen/Qwen3.8-Max": ModelInfo(
        id="Qwen/Qwen3.8-Max", name="Qwen 3.8 Max", category=ModelCategory.CODE,
        description="Autonomous long-horizon coding, 1M context, effort control.",
        best_for=["autonomous implementation", "multi-step coding"],
        skill_affinity=["planning", "automation"], tier=2,
        cost_in=2.0, cost_out=6.0),
    "google/gemini-3.7-flash": ModelInfo(
        id="google/gemini-3.7-flash", name="Gemini 3.7 Flash", category=ModelCategory.DATA,
        description="Higher-quality coding and agentic workflows, fewer tokens, 1.05M context.",
        best_for=["data analysis", "large-table reasoning", "multimodal"],
        skill_affinity=["data", "performance"], tier=1,
        cost_in=0.75, cost_out=3.75),
    "xai/grok-4.6": ModelInfo(
        id="xai/grok-4.6", name="Grok 4.6", category=ModelCategory.GENERAL,
        description="Frontier performance for coding, knowledge work, STEM.",
        best_for=["STEM reasoning", "knowledge synthesis"],
        skill_affinity=["research", "quantum"], tier=2,
        cost_in=2.0, cost_out=6.0),
    "stealth/ox-alpha": ModelInfo(
        id="stealth/ox-alpha", name="Ox Alpha", category=ModelCategory.GENERAL,
        description="Long-horizon coding, agentic work, visual context. $0 on plan.",
        best_for=["default sessions", "agentic work", "visual context"],
        skill_affinity=["breakthrough-overdrive-innovation", "neuro"], tier=2,
        cost_in=0.0, cost_out=0.0),
}


def get_model(model_id: str) -> ModelInfo | None:
    return MODELS.get(model_id)


def get_models_by_category(category: ModelCategory) -> list[ModelInfo]:
    return [m for m in MODELS.values() if m.category is category]


def get_models_by_skill(skill_id: str) -> list[ModelInfo]:
    return [m for m in MODELS.values() if skill_id in m.skill_affinity]


def get_models_by_tier(tier: int) -> list[ModelInfo]:
    return [m for m in MODELS.values() if m.tier == tier]


def search_models(query: str) -> list[ModelInfo]:
    q = query.lower()
    return [m for m in MODELS.values()
            if q in m.id.lower() or q in m.name.lower() or q in m.description.lower()
            or any(q in b for b in m.best_for)]


def get_model_ids() -> list[str]:
    return list(MODELS.keys())


def get_model_count() -> int:
    return len(MODELS)


def get_chainable_models(model_id: str) -> list[ModelInfo]:
    m = MODELS.get(model_id)
    if not m:
        return []
    return [MODELS[c] for c in m.can_chain_with if c in MODELS]


def can_models_chain(model_a_id: str, model_b_id: str) -> bool:
    a, b = MODELS.get(model_a_id), MODELS.get(model_b_id)
    return bool(a and b and (model_b_id in a.can_chain_with or model_a_id in b.can_chain_with))


def get_chain_length(model_id: str, visited: set | None = None) -> int:
    visited = visited or set()
    if model_id in visited or model_id not in MODELS:
        return 0
    visited.add(model_id)
    return 1 + max((get_chain_length(c, visited) for c in MODELS[model_id].can_chain_with), default=0)


def get_decomposition(model_id: str) -> list[ModelInfo]:
    m = MODELS.get(model_id)
    if not m:
        return []
    return [MODELS[c] for c in m.decomposes_to if c in MODELS]


# Predefined chains use REAL ids only. Escalation pattern: cheap first, flagship on need.
PREDEFINED_CHAINS: dict[str, dict] = {
    "cheap-first": {
        "description": "Try cheap tier, escalate to flagship only on failure/complexity",
        "steps": ["deepseek/deepseek-v4-flash", "claude-sonnet-5", "claude-opus-5"],
    },
    "review-gauntlet": {
        "description": "Implement with balanced model, review with different-family flagship",
        "steps": ["claude-sonnet-5", "gpt-5.6-sol", "code-hardener-human-review"],
    },
    "bulk-then-focus": {
        "description": "Triage volume with tier-1, deep-dive survivors with tier-3",
        "steps": ["gpt-5.6-luna", "claude-fable-5"],
    },
}


def get_predefined_chain(chain_name: str) -> dict | None:
    return PREDEFINED_CHAINS.get(chain_name)


def get_all_chain_names() -> list[str]:
    return list(PREDEFINED_CHAINS.keys())


def get_chains_for_task(task_type: str) -> list[str]:
    mapping = {
        "code_review": ["review-gauntlet"],
        "cost_sensitive": ["cheap-first", "bulk-then-focus"],
        "implementation": ["cheap-first"],
        "analysis": ["bulk-then-focus"],
    }
    return mapping.get(task_type, [])


if __name__ == "__main__":
    print(f"registry: {get_model_count()} real models, {len(get_all_chain_names())} chains")
