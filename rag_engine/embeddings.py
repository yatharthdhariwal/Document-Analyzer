"""Embedding generator using SentenceTransformers with deterministic Hashing-TFIDF fallback."""
from typing import List
import numpy as np
from sklearn.feature_extraction.text import HashingVectorizer

from backend.config import settings
from backend.logging_config import logger


class EmbeddingService:
    """Generates L2-normalized dense embeddings for semantic retrieval."""

    def __init__(self) -> None:
        self._st_model = None
        self._st_checked = False
        self._fallback_dim = 384
        self._hashing = HashingVectorizer(
            n_features=self._fallback_dim,
            ngram_range=(1, 2),
            stop_words="english",
            alternate_sign=False,
            norm="l2",
        )

    def _get_st_model(self):
        if not settings.USE_TRANSFORMER_MODELS:
            return None
        if not self._st_checked:
            self._st_checked = True
            try:
                from sentence_transformers import SentenceTransformer
                self._st_model = SentenceTransformer(settings.EMBEDDING_MODEL, device="cpu")
                logger.info(f"Loaded SentenceTransformer model: {settings.EMBEDDING_MODEL}")
            except Exception as exc:
                logger.info(f"SentenceTransformer unavailable (using 384-d Hashing-Ngram embedder): {exc}")
                self._st_model = None
        return self._st_model

    @property
    def dimension(self) -> int:
        model = self._get_st_model()
        if model is not None:
            return int(model.get_sentence_embedding_dimension())
        return self._fallback_dim

    @property
    def backend_name(self) -> str:
        if self._get_st_model() is not None:
            return f"sentence-transformers:{settings.EMBEDDING_MODEL}"
        return "sklearn:hashing-ngram-384d"

    def embed_texts(self, texts: List[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dimension), dtype=np.float32)

        model = self._get_st_model()
        if model is not None:
            vecs = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
            return np.asarray(vecs, dtype=np.float32)

        sparse = self._hashing.transform(texts)
        dense = sparse.toarray().astype(np.float32)
        norms = np.linalg.norm(dense, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        return dense / norms


embedding_service = EmbeddingService()
