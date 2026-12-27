"""
Offline retrieval benchmark (runs in CI, no Gemini key or Qdrant server needed).

Uses the snapshots from scripts/build_eval_fixtures.py: real Gemini document and
query embeddings plus the production query rewrites. The real retrieval code
(section shortcuts, vector search, no-data gate) runs against an in-memory
Qdrant built from those vectors, and every in-scope question in evals/<law>.jsonl
must find one of its expected sections in the top-k (Hit@5 >= 85% per law).

The corpus is small (a statute excerpt), so Hit@5 alone is a weak signal: top-5
can be a third of all chunks. Hit@1 and MRR are therefore asserted too, with
floors set just under the measured baseline so a ranking regression fails CI.

If this fails after changing chunking, prompts or the embedding model, rebuild
the fixtures (python scripts/build_eval_fixtures.py) and re-check the misses.
"""
import json
from pathlib import Path

import numpy as np
import pytest
from qdrant_client import QdrantClient

import core.config as config
import core.retrieve as retrieve
from core.schema import Chunk
from core.store import VectorStore

FIXTURES = Path("evals/fixtures")
HIT_AT_5_TARGET = 0.85
# Floors per law, set just below the measured baseline (see progress-log).
# Baseline 2026-12-27: contract_act Hit@1 90.8% MRR 0.949; ppc Hit@1 96.3% MRR 0.981.
HIT_AT_1_FLOOR = {"contract_act": 0.88, "ppc": 0.92}
MRR_FLOOR = {"contract_act": 0.93, "ppc": 0.95}
LAWS = sorted(p.name.split(".")[0] for p in FIXTURES.glob("*.corpus.jsonl"))


class _InMemoryStore(VectorStore):
    def __init__(self):  # noqa: D401 - bypass server/disk discovery
        self.path = ":memory:"
        self.collection_name = "eval_" + "legal_docs"
        self.dim = config.get_settings().EMBED_DIM
        self.client = QdrantClient(":memory:")

    def __exit__(self, *exc):  # keep the in-memory index alive across queries
        return False


def _load(law_id):
    chunks = [Chunk(**json.loads(line)) for line in (FIXTURES / f"{law_id}.corpus.jsonl").open(encoding="utf-8") if line.strip()]
    vectors = np.load(FIXTURES / f"{law_id}.corpus.npy")
    queries = json.loads((FIXTURES / f"{law_id}.queries.json").read_text(encoding="utf-8"))
    qvecs = np.load(FIXTURES / f"{law_id}.queries.npy")
    cases = [json.loads(line) for line in Path(f"evals/{law_id}.jsonl").open(encoding="utf-8") if line.strip()]
    return chunks, vectors, queries, qvecs, cases


def test_fixtures_exist():
    assert LAWS, "No eval fixtures found: run python scripts/build_eval_fixtures.py"


@pytest.mark.parametrize("law_id", LAWS)
def test_fixtures_match_eval_questions(law_id):
    _, vectors, queries, qvecs, cases = _load(law_id)
    assert [q["q"] for q in queries] == [c["q"] for c in cases], (
        f"evals/{law_id}.jsonl changed: rebuild fixtures with python scripts/build_eval_fixtures.py --law {law_id}"
    )
    assert len(qvecs) == len(queries)
    assert vectors.shape[1] == config.get_settings().EMBED_DIM


@pytest.mark.parametrize("law_id", LAWS)
def test_retrieval_hit_at_5(law_id, monkeypatch):
    chunks, vectors, queries, qvecs, cases = _load(law_id)
    store = _InMemoryStore()
    store.ensure_collection()
    store.upsert_chunks(chunks, vectors)

    rewrites = {q["q"]: q["rewritten"] for q in queries}
    vec_by_text = {q["rewritten"]: qvecs[i] for i, q in enumerate(queries)}
    monkeypatch.setattr(retrieve, "VectorStore", lambda *a, **k: store)
    monkeypatch.setattr(retrieve, "rewrite_query", lambda q: rewrites[q])
    monkeypatch.setattr(retrieve, "embed_texts", lambda texts, task_type=None: np.stack([vec_by_text[t] for t in texts]))
    # A configured key keeps the production no-data cutoff (MIN_SCORE).
    monkeypatch.setattr(config.get_settings(), "GEMINI_API_KEY", "offline-fixture")

    in_scope = [c for c in cases if c["type"] == "in_scope"]
    misses, not_first, reciprocal = [], [], []
    for case in in_scope:
        found, _, _ = retrieve.retrieve_relevant_chunks(case["q"], law_ids=[law_id], top_k=5)
        sections = [c.section for c in found]
        expected = {str(e) for e in case["expected_sections"]}
        rank = next((i for i, sec in enumerate(sections, 1) if sec in expected), None)
        reciprocal.append(1 / rank if rank else 0.0)
        if rank is None:
            misses.append(f"{case['q']!r} expected {sorted(expected)} got {sections}")
        elif rank > 1:
            not_first.append(f"{case['q']!r} expected {sorted(expected)} at rank {rank}: {sections}")

    n = len(in_scope)
    hit5 = 1 - len(misses) / n
    hit1 = sum(1 for r in reciprocal if r == 1.0) / n
    mrr = sum(reciprocal) / n
    print(f"\n{law_id}: Hit@5 = {hit5:.1%}  Hit@1 = {hit1:.1%}  MRR = {mrr:.3f}  (n={n})")
    for m in misses:
        print("  MISS ", m)
    for m in not_first:
        print("  RANK>1", m)
    assert hit5 >= HIT_AT_5_TARGET, f"{law_id} Hit@5 {hit5:.1%} < {HIT_AT_5_TARGET:.0%}:\n" + "\n".join(misses)
    assert hit1 >= HIT_AT_1_FLOOR[law_id], f"{law_id} Hit@1 regressed to {hit1:.1%}:\n" + "\n".join(not_first + misses)
    assert mrr >= MRR_FLOOR[law_id], f"{law_id} MRR regressed to {mrr:.3f}"
