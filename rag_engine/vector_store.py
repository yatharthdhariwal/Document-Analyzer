"""FAISS vector store with BM25 hybrid retrieval, reranking, and document-level filtering."""
import json
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional
import faiss
import numpy as np
from rank_bm25 import BM25Okapi

from backend.config import settings
from backend.logging_config import logger
from rag_engine.embeddings import embedding_service


@dataclass
class RetrievedChunk:
    document_id: int
    filename: str
    chunk_index: int
    page_number: int
    section_title: Optional[str]
    content: str
    dense_score: float
    bm25_score: float
    combined_score: float


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


class FaissVectorStore:
    """Thread-safe persisted FAISS index with metadata and BM25 hybrid reranking."""

    def __init__(self, index_dir: Optional[Path] = None) -> None:
        self.index_dir = index_dir or settings.INDEX_DIR
        self.index_dir.mkdir(parents=True, exist_ok=True)
        self.index_path = self.index_dir / "docuintel.faiss"
        self.meta_path = self.index_dir / "metadata.json"
        self._lock = threading.RLock()
        self.metadata: List[Dict[str, Any]] = []
        self.index: Optional[faiss.IndexFlatIP] = None
        self._load()

    def _load(self) -> None:
        with self._lock:
            dim = embedding_service.dimension
            if self.index_path.exists() and self.meta_path.exists():
                try:
                    loaded_idx = faiss.read_index(str(self.index_path))
                    loaded_meta = json.loads(self.meta_path.read_text(encoding="utf-8"))
                    if loaded_idx.d == dim and loaded_idx.ntotal == len(loaded_meta):
                        self.index = loaded_idx
                        self.metadata = loaded_meta
                        logger.info(f"Loaded FAISS index with {len(self.metadata)} chunks (dim={dim}).")
                        return
                except Exception as exc:
                    logger.warning(f"Could not load existing FAISS index, initializing fresh: {exc}")
            self.index = faiss.IndexFlatIP(dim)
            self.metadata = []

    def _save(self) -> None:
        if self.index is not None:
            faiss.write_index(self.index, str(self.index_path))
        self.meta_path.write_text(json.dumps(self.metadata, ensure_ascii=False), encoding="utf-8")

    def add_document_chunks(
        self,
        document_id: int,
        filename: str,
        chunks: List[Dict[str, Any]],
    ) -> int:
        if not chunks:
            return 0
        texts = [c["content"] for c in chunks]
        vectors = embedding_service.embed_texts(texts)

        with self._lock:
            # Remove any stale chunks for this document_id first
            self._remove_document_unlocked(document_id)
            if self.index is None or self.index.d != vectors.shape[1]:
                self.index = faiss.IndexFlatIP(vectors.shape[1])
                self.metadata = []

            self.index.add(vectors)
            for c in chunks:
                self.metadata.append(
                    {
                        "document_id": document_id,
                        "filename": filename,
                        "chunk_index": c["chunk_index"],
                        "page_number": c["page_number"],
                        "section_title": c.get("section_title"),
                        "content": c["content"],
                    }
                )
            self._save()
        return len(chunks)

    def _remove_document_unlocked(self, document_id: int) -> None:
        keep_indices = [i for i, m in enumerate(self.metadata) if m["document_id"] != document_id]
        if len(keep_indices) == len(self.metadata):
            return
        if not keep_indices:
            self.index = faiss.IndexFlatIP(embedding_service.dimension)
            self.metadata = []
            return
        kept_meta = [self.metadata[i] for i in keep_indices]
        vectors = embedding_service.embed_texts([m["content"] for m in kept_meta])
        self.index = faiss.IndexFlatIP(vectors.shape[1])
        self.index.add(vectors)
        self.metadata = kept_meta

    def remove_document(self, document_id: int) -> None:
        with self._lock:
            self._remove_document_unlocked(document_id)
            self._save()

    def search(
        self,
        query: str,
        top_k: int = 6,
        document_ids: Optional[List[int]] = None,
    ) -> List[RetrievedChunk]:
        with self._lock:
            if not self.metadata or self.index is None or self.index.ntotal == 0:
                return []

            # Filter candidate pool
            candidate_indices = [
                i
                for i, m in enumerate(self.metadata)
                if not document_ids or m["document_id"] in document_ids
            ]
            if not candidate_indices:
                return []

            q_vec = embedding_service.embed_texts([query])
            # Search entire index (fast for IndexFlatIP) then filter to document_ids
            k_search = min(self.index.ntotal, max(top_k * 8, 50))
            scores, ids = self.index.search(q_vec, k_search)

            dense_map: Dict[int, float] = {}
            for score, idx in zip(scores[0], ids[0]):
                if idx >= 0 and (not document_ids or self.metadata[idx]["document_id"] in document_ids):
                    dense_map[int(idx)] = max(0.0, float(score))

            # Ensure we also score all candidate_indices with BM25 for hybrid reranking
            bm25_corpus = [_tokenize(self.metadata[i]["content"]) for i in candidate_indices]
            bm25 = BM25Okapi(bm25_corpus)
            q_tokens = _tokenize(query)
            raw_bm25 = bm25.get_scores(q_tokens) if q_tokens else np.zeros(len(candidate_indices))
            max_bm25 = float(np.max(raw_bm25)) if len(raw_bm25) > 0 else 0.0

            bm25_map: Dict[int, float] = {}
            for local_i, global_i in enumerate(candidate_indices):
                norm_b = float(raw_bm25[local_i] / max_bm25) if max_bm25 > 0 else 0.0
                bm25_map[global_i] = norm_b

            # Combine dense semantic similarity + normalized BM25 lexical relevance
            ranked: List[RetrievedChunk] = []
            all_pool = set(dense_map.keys()) | {
                idx for idx, b in bm25_map.items() if b > 0.15
            }
            for idx in all_pool:
                d_score = dense_map.get(idx, 0.0)
                b_score = bm25_map.get(idx, 0.0)
                combined = 0.55 * d_score + 0.45 * b_score
                m = self.metadata[idx]
                ranked.append(
                    RetrievedChunk(
                        document_id=m["document_id"],
                        filename=m["filename"],
                        chunk_index=m["chunk_index"],
                        page_number=m["page_number"],
                        section_title=m.get("section_title"),
                        content=m["content"],
                        dense_score=round(d_score, 4),
                        bm25_score=round(b_score, 4),
                        combined_score=round(combined, 4),
                    )
                )

            ranked.sort(key=lambda r: r.combined_score, reverse=True)
            return ranked[:top_k]


vector_store = FaissVectorStore()
