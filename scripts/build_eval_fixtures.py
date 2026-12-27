"""
Builds the offline retrieval-eval fixtures used by tests/test_retrieval_eval.py.

CI has no Gemini key, so the eval cannot embed queries there. This script runs
the production query path once (rewrite_query -> embed_texts RETRIEVAL_QUERY)
for every question in evals/<law>.jsonl and snapshots, per enabled law:

  evals/fixtures/<law>.corpus.jsonl   chunk payloads (from data/chunks/<law>.jsonl)
  evals/fixtures/<law>.corpus.npy     their document embeddings (hash-validated cache)
  evals/fixtures/<law>.queries.json   [{"q", "rewritten"}] in eval-file order
  evals/fixtures/<law>.queries.npy    query embeddings

Re-run after changing eval questions, chunking, laws.yaml or the embedding model:
    python scripts/build_eval_fixtures.py            # all enabled laws
    python scripts/build_eval_fixtures.py --law ppc
Requires GEMINI_API_KEY. Rewrites are throttled to stay under free-tier limits.
"""
import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core.config import get_enabled_laws, get_settings  # noqa: E402
from core.llm import embed_texts  # noqa: E402
from core.retrieve import _needs_rewrite, rewrite_query  # noqa: E402

FIXTURES = Path("evals/fixtures")


def _embed_text(c: dict) -> str:
    # Must match ingest._embed_text.
    return f"{c['law_name']} Section {c['section']}: {c['title']}\n{c['text']}"


def build(law_id: str, throttle: float) -> None:
    chunks = [json.loads(line) for line in Path(f"data/chunks/{law_id}.jsonl").open(encoding="utf-8") if line.strip()]
    vecs = np.load(f"data/chunks/{law_id}.embeddings.npy")
    meta = json.loads(Path(f"data/chunks/{law_id}.embeddings.meta.json").read_text(encoding="utf-8"))
    hashes = [hashlib.sha256(_embed_text(c).encode("utf-8")).hexdigest() for c in chunks]
    if hashes != meta or len(vecs) != len(chunks):
        raise SystemExit(f"{law_id}: embedding cache does not match chunks. Run: python ingest.py run --law {law_id} --stages chunk,index")

    cases = [json.loads(line) for line in Path(f"evals/{law_id}.jsonl").open(encoding="utf-8") if line.strip()]
    queries = []
    for i, case in enumerate(cases, 1):
        q = case["q"]
        needs_llm = _needs_rewrite(q)
        rewritten = rewrite_query(q)
        if needs_llm:
            time.sleep(throttle)
        queries.append({"q": q, "rewritten": rewritten})
        print(f"[{law_id} {i:03d}/{len(cases)}] {q[:50]!r} -> {rewritten[:60]!r}")

    qvecs = embed_texts([x["rewritten"] for x in queries], task_type="RETRIEVAL_QUERY")

    FIXTURES.mkdir(parents=True, exist_ok=True)
    with (FIXTURES / f"{law_id}.corpus.jsonl").open("w", encoding="utf-8") as f:
        for c in chunks:
            f.write(json.dumps(c, ensure_ascii=False) + "\n")
    np.save(FIXTURES / f"{law_id}.corpus.npy", vecs.astype(np.float32))
    (FIXTURES / f"{law_id}.queries.json").write_text(json.dumps(queries, ensure_ascii=False, indent=1), encoding="utf-8")
    np.save(FIXTURES / f"{law_id}.queries.npy", np.asarray(qvecs, dtype=np.float32))
    print(f"{law_id}: wrote {len(chunks)} chunks, {len(queries)} queries to {FIXTURES}/")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--law", help="Only this law_id")
    parser.add_argument("--throttle", type=float, default=6.5, help="Seconds between LLM rewrites (default 6.5)")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Urdu on Windows consoles
    if not get_settings().GEMINI_API_KEY:
        raise SystemExit("GEMINI_API_KEY is required to build eval fixtures.")
    laws = [args.law] if args.law else list(get_enabled_laws())
    for law_id in laws:
        build(law_id, args.throttle)
    return 0


if __name__ == "__main__":
    sys.exit(main())
