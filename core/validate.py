"""
Citation Verification Guardrail:
Validates that every citation references a retrieved chunk and that the cited quote
exists character-for-character (verbatim, whitespace normalized) within that chunk.
Enforces non-negotiable citation accuracy.
"""
import re
from typing import Optional
from core.schema import Chunk, Citation


def normalize_whitespace(text: str) -> str:
    """Normalizes whitespace and standardizes quotation marks/dashes for comparison."""
    t = re.sub(r"\s+", " ", text)
    t = t.replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'")
    t = t.replace("—", "-").replace("–", "-")
    return t.strip()


def validate_citations(
    citations: list[Citation],
    retrieved_chunks: list[Chunk]
) -> tuple[list[Citation], list[str]]:
    """
    Validates a list of citations against retrieved chunks.
    Returns: (valid_citations, list_of_rejection_reasons)
    """
    chunks_by_id = {c.id: c for c in retrieved_chunks}
    valid_citations: list[Citation] = []
    rejections: list[str] = []

    for cit in citations:
        # Check 1: Citation chunk ID exists in retrieved set
        # Check exact ID or base section ID (e.g. contract_act:73 matches contract_act:73#1)
        target_chunk: Optional[Chunk] = None
        if cit.id in chunks_by_id:
            target_chunk = chunks_by_id[cit.id]
        else:
            # Check prefix match for split chunks
            for cid, chunk in chunks_by_id.items():
                if cid.startswith(cit.id + "#") or cit.id.startswith(cid + "#"):
                    target_chunk = chunk
                    break

        if not target_chunk:
            rejections.append(f"Rejected citation [{cit.id}]: chunk was not among retrieved results.")
            continue

        # Check 2: Cited quote exists verbatim in chunk text
        norm_quote = normalize_whitespace(cit.quote)
        norm_text = normalize_whitespace(target_chunk.text)

        if not norm_quote:
            rejections.append(f"Rejected citation [{cit.id}]: empty quotation provided.")
            continue

        if norm_quote not in norm_text:
            # Try a sub-quote or first sentence if quote is long
            rejections.append(
                f"Rejected citation [{cit.id}]: quote '{cit.quote[:40]}...' does not exist verbatim in statutory text."
            )
            continue

        # Enrich citation with verified metadata from chunk payload
        enriched = Citation(
            id=target_chunk.id,
            law_name=target_chunk.law_name,
            section=target_chunk.section,
            title=target_chunk.title,
            quote=cit.quote,
            page_start=target_chunk.page_start
        )
        valid_citations.append(enriched)

    return valid_citations, rejections


# ================= Answer-text grounding =================
# Citations alone are not enough: a model can return one valid citation and
# still invent a section number or cite a block it was never given. These
# checks are generic (no statute names) and need no extra LLM call.

# Inline citation marker the model is told to use, e.g. [law_id:73] or [law_id:2#4].
CITE_MARKER = re.compile(r"\[\s*([A-Za-z0-9_\-]+:[0-9A-Za-z#\-]+)\s*\]")
# A section/article reference in English, Roman Urdu or Urdu script.
SECTION_MENTION = re.compile(
    r"(?:\b(?:sections?|secs?\.?|s\.|articles?|arts?\.?|dafa|dafah)\s*|دفعہ\s*)(\d+[A-Z]{0,2})\b",
    re.IGNORECASE,
)
_NUMBER = re.compile(r"\b(\d+[A-Z]{0,2})\b")
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?۔])\s+")


def _id_matches(cid: str, allowed: set[str]) -> bool:
    if cid in allowed:
        return True
    return any(a.startswith(cid + "#") or cid.startswith(a + "#") for a in allowed)


def ground_answer_text(
    answer: str,
    valid_citations: list[Citation],
    retrieved_chunks: list[Chunk],
) -> tuple[str, list[str]]:
    """Removes sentences that are not grounded in the retrieved context.

    A sentence is dropped when it
      * carries an inline marker [id] that is not one of the verified citations, or
      * names a section/article number that appears nowhere in the retrieved
        chunks (neither as a chunk's section nor inside a chunk's text).
    Returns (grounded_answer, dropped_sentences). An empty grounded answer
    means nothing in the model's answer survived and the caller should refuse.
    """
    allowed_ids = {c.id for c in valid_citations}
    known_numbers: set[str] = set()
    for ch in retrieved_chunks:
        known_numbers.add(ch.section.upper())
        known_numbers.update(n.upper() for n in _NUMBER.findall(ch.text))

    kept_lines: list[str] = []
    dropped: list[str] = []
    for line in answer.splitlines():
        kept_sentences = []
        for sentence in _SENTENCE_SPLIT.split(line):
            bad_marker = any(not _id_matches(m, allowed_ids) for m in CITE_MARKER.findall(sentence))
            bad_section = any(n.upper() not in known_numbers for n in SECTION_MENTION.findall(sentence))
            if bad_marker or bad_section:
                if sentence.strip():
                    dropped.append(sentence.strip())
            else:
                kept_sentences.append(sentence)
        kept_lines.append(" ".join(s for s in kept_sentences if s.strip()) if kept_sentences else "")

    grounded = "\n".join(kept_lines).strip()
    grounded = re.sub(r"\n{3,}", "\n\n", grounded)
    return grounded, dropped
