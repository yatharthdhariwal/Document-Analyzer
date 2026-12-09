"""Document Comparison Engine: semantic, lexical, structural, entity, and clause diffing."""
import difflib
import re
from typing import Any, Dict, List
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from rag_engine.embeddings import embedding_service


def compare_documents(
    doc_a_meta: Dict[str, Any],
    doc_b_meta: Dict[str, Any],
    text_a: str,
    text_b: str,
    entities_a: List[Dict[str, Any]],
    entities_b: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Compare two documents across semantic, lexical, structural, entity, and clause dimensions."""

    # 1. Semantic similarity (dense embeddings)
    if text_a.strip() and text_b.strip():
        vecs = embedding_service.embed_texts([text_a[:15000], text_b[:15000]])
        sem_sim = float(np.dot(vecs[0], vecs[1]))
    else:
        sem_sim = 0.0

    # 2. Lexical similarity (TF-IDF cosine)
    if text_a.strip() and text_b.strip():
        try:
            vec = TfidfVectorizer(stop_words="english", max_features=5000)
            mat = vec.fit_transform([text_a, text_b])
            lex_sim = float(cosine_similarity(mat[0:1], mat[1:2])[0][0])
        except ValueError:
            lex_sim = 0.0
    else:
        lex_sim = 0.0

    # 3. Structural / Section differences
    secs_a = {s["title"].strip().lower(): s["title"] for s in doc_a_meta.get("structure", []) if s.get("title")}
    secs_b = {s["title"].strip().lower(): s["title"] for s in doc_b_meta.get("structure", []) if s.get("title")}
    missing_in_b = [secs_a[k] for k in secs_a if k not in secs_b]
    added_in_b = [secs_b[k] for k in secs_b if k not in secs_a]
    common_sections = [secs_a[k] for k in secs_a if k in secs_b]

    # 4. Entity differences (Dates, Deadlines, Money, Organizations, Technical Specs)
    def entity_set(ents: List[Dict[str, Any]], types: set) -> set:
        return {e["value"].strip() for e in ents if e.get("entity_type") in types}

    dates_a = entity_set(entities_a, {"DATE", "DEADLINE"})
    dates_b = entity_set(entities_b, {"DATE", "DEADLINE"})
    money_a = entity_set(entities_a, {"MONEY"})
    money_b = entity_set(entities_b, {"MONEY"})

    # 5. Clause differences
    clauses_a = {c["clause_type"] for c in doc_a_meta.get("clauses", [])}
    clauses_b = {c["clause_type"] for c in doc_b_meta.get("clauses", [])}

    # 6. Terminology shifts (top unique keywords per document)
    kw_a = {k["term"] for k in doc_a_meta.get("keywords", [])}
    kw_b = {k["term"] for k in doc_b_meta.get("keywords", [])}

    # 7. Sentence-level diff highlights & potential contradictions
    sents_a = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text_a[:12000]) if len(s.strip()) > 20]
    sents_b = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text_b[:12000]) if len(s.strip()) > 20]

    matcher = difflib.SequenceMatcher(None, sents_a[:80], sents_b[:80])
    removed_highlights: List[str] = []
    added_highlights: List[str] = []
    potential_contradictions: List[Dict[str, str]] = []

    negation_re = re.compile(r"\b(?:not|no|never|neither|without|shall not|must not|prohibited)\b", re.IGNORECASE)
    num_re = re.compile(r"\b\d+(?:[.,]\d+)?%?\b")

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "delete":
            removed_highlights.extend(sents_a[i1:i2][:5])
        elif tag == "insert":
            added_highlights.extend(sents_b[j1:j2][:5])
        elif tag == "replace":
            left = sents_a[i1:i2]
            right = sents_b[j1:j2]
            removed_highlights.extend(left[:4])
            added_highlights.extend(right[:4])
            # Heuristic contradiction check: polarity flip or numeric change in aligned sentences
            for l_s, r_s in zip(left, right):
                l_neg = bool(negation_re.search(l_s))
                r_neg = bool(negation_re.search(r_s))
                l_nums = num_re.findall(l_s)
                r_nums = num_re.findall(r_s)
                if l_neg != r_neg or (l_nums and r_nums and l_nums != r_nums):
                    potential_contradictions.append(
                        {
                            "doc_a_statement": l_s[:280],
                            "doc_b_statement": r_s[:280],
                            "reason": "Polarity change (negation)" if l_neg != r_neg else f"Numeric/value change ({l_nums} vs {r_nums})",
                        }
                    )

    return {
        "doc_a": {"id": doc_a_meta["id"], "filename": doc_a_meta["filename"]},
        "doc_b": {"id": doc_b_meta["id"], "filename": doc_b_meta["filename"]},
        "semantic_similarity": round(max(0.0, min(1.0, sem_sim)), 4),
        "lexical_similarity": round(max(0.0, min(1.0, lex_sim)), 4),
        "legal_disclaimer": (
            "Note: High semantic or lexical similarity does not imply legal equivalence. "
            "Subtle wording, negation, or numeric changes can alter legal or financial obligations."
        ),
        "sections": {
            "common": common_sections[:20],
            "missing_in_doc_b": missing_in_b[:20],
            "added_in_doc_b": added_in_b[:20],
        },
        "dates_and_deadlines": {
            "only_in_doc_a": sorted(dates_a - dates_b)[:25],
            "only_in_doc_b": sorted(dates_b - dates_a)[:25],
            "shared": sorted(dates_a & dates_b)[:25],
        },
        "financial_values": {
            "only_in_doc_a": sorted(money_a - money_b)[:25],
            "only_in_doc_b": sorted(money_b - money_a)[:25],
            "shared": sorted(money_a & money_b)[:25],
        },
        "clauses": {
            "only_in_doc_a": sorted(clauses_a - clauses_b),
            "only_in_doc_b": sorted(clauses_b - clauses_a),
            "shared": sorted(clauses_a & clauses_b),
        },
        "terminology_changes": {
            "unique_to_doc_a": sorted(kw_a - kw_b)[:15],
            "unique_to_doc_b": sorted(kw_b - kw_a)[:15],
        },
        "potential_contradictions": potential_contradictions[:15],
        "content_diff": {
            "removed_or_changed_from_doc_a": removed_highlights[:12],
            "added_or_changed_in_doc_b": added_highlights[:12],
        },
    }
