"""
Reproducible ML Evaluation Suite for DocuIntel.
Computes real metrics from actual model runs:
1. Document Classification (Accuracy, Precision, Recall, F1, Confusion Matrix)
2. Information Retrieval (Recall@K, Precision@K, MRR, NDCG@K)
3. Summarization (ROUGE-1, ROUGE-2, ROUGE-L)
4. Entity Extraction (Entity-level Precision, Recall, F1)
5. Document Processing & OCR (Success rate, Latency, Character Error Rate)
"""
import io
import json
import math
import time
from pathlib import Path
from typing import Any, Dict, List
import numpy as np
from PIL import Image, ImageDraw
from rouge_score import rouge_scorer
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support

from document_processing.ocr_engine import ocr_engine
from ml_engine.analyzer import document_analyzer
from ml_engine.classifier import document_classifier
from ml_engine.ner_extractor import ner_extractor
from rag_engine.chunker import chunk_pages
from rag_engine.vector_store import FaissVectorStore

CLASSIFICATION_DATASET = [
    ("Abstract: We propose a transformer architecture for document layout analysis. Experiments on PubLayNet achieve 94.2% F1 score. References: [1] Vaswani et al.", "Academic Research Paper"),
    ("This Master Services Agreement is entered into by Acme Corp. WHEREAS Provider shall indemnify Client against third-party claims. Governing Law: Delaware.", "Legal Agreement / Contract"),
    ("Consolidated Balance Sheet as of December 31, 2025. Total Assets: $14,200,000. Liabilities: $5,100,000. EBITDA: $3,400,000. Net Income: $2,150,000.", "Financial Statement"),
    ("INVOICE #INV-8841. Bill To: Globex Inc. Due Date: 2026-01-15. Subtotal: $4,500.00. Tax: $450.00. Total Amount Due: $4,950.00. Payment Terms: Net 30.", "Invoice / Receipt"),
    ("Executive Summary: Q3 market analysis shows 18% revenue growth and strong customer retention KPIs across enterprise accounts.", "Business Report"),
    ("REST API Reference: POST /api/v1/documents accepts multipart/form-data. Configure environment variables in .env and deploy via Docker Compose.", "Technical Documentation"),
    ("Curriculum Vitae - John Doe. Education: B.Tech CSE (AI & ML). Skills: Python, PyTorch, FastAPI, React. Work Experience: ML Intern at TechCorp.", "Resume / CV"),
]

NER_DATASET = [
    {
        "text": "Acme Technologies Inc. signed a contract on 2026-03-15 for $125,000. Contact alice@acmetech.com for details.",
        "gold": {
            ("ORGANIZATION", "acme technologies inc."),
            ("DATE", "2026-03-15"),
            ("MONEY", "$125,000"),
            ("EMAIL", "alice@acmetech.com"),
        },
    },
    {
        "text": "Invoice due by May 20, 2026 for EUR 8,500. Send remittance to billing@globex.io or Globex LLC.",
        "gold": {
            ("DEADLINE", "may 20, 2026"),
            ("MONEY", "eur 8,500"),
            ("EMAIL", "billing@globex.io"),
            ("ORGANIZATION", "globex llc"),
        },
    },
]

SUMMARIZATION_DATASET = [
    {
        "text": (
            "DocuIntel is an enterprise document intelligence platform designed to process digital and scanned documents. "
            "It automatically detects scanned PDF pages and routes them through an ONNX-based OCR engine. "
            "The system extracts named entities including people, organizations, dates, and financial obligations. "
            "For question answering, DocuIntel uses a hybrid FAISS vector index combined with BM25 lexical reranking. "
            "Every generated answer includes page-level citations and source excerpts to prevent hallucinations."
        ),
        "reference": (
            "DocuIntel processes digital and scanned documents using OCR, extracts named entities, "
            "and answers questions using hybrid FAISS and BM25 retrieval with page-level citations."
        ),
    }
]


def _levenshtein(a: str, b: str) -> int:
    if len(a) < len(b):
        return _levenshtein(b, a)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a):
        curr = [i + 1]
        for j, cb in enumerate(b):
            curr.append(min(prev[j + 1] + 1, curr[j] + 1, prev[j] + (ca != cb)))
        prev = curr
    return prev[-1]


def evaluate_classification() -> Dict[str, Any]:
    y_true = [label for _, label in CLASSIFICATION_DATASET]
    y_pred = [document_classifier.classify(text).category for text, _ in CLASSIFICATION_DATASET]
    labels = sorted(set(y_true))
    acc = accuracy_score(y_true, y_pred)
    p, r, f1, _ = precision_recall_fscore_support(y_true, y_pred, labels=labels, average="macro", zero_division=0)
    cm = confusion_matrix(y_true, y_pred, labels=labels).tolist()
    return {
        "samples": len(y_true),
        "accuracy": round(float(acc), 4),
        "macro_precision": round(float(p), 4),
        "macro_recall": round(float(r), 4),
        "macro_f1": round(float(f1), 4),
        "labels": labels,
        "confusion_matrix": cm,
    }


def evaluate_ner() -> Dict[str, Any]:
    tp = fp = fn = 0
    for item in NER_DATASET:
        preds = {
            (e.entity_type, e.value.lower())
            for e in ner_extractor.extract_from_pages([(1, item["text"])])
            if e.entity_type in {"ORGANIZATION", "DATE", "DEADLINE", "MONEY", "EMAIL"}
        }
        gold = item["gold"]
        tp += len(preds & gold)
        fp += len(preds - gold)
        fn += len(gold - preds)

    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    return {
        "samples": len(NER_DATASET),
        "true_positives": tp,
        "false_positives": fp,
        "false_negatives": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
    }


def evaluate_summarization() -> Dict[str, Any]:
    scorer = rouge_scorer.RougeScorer(["rouge1", "rouge2", "rougeL"], use_stemmer=True)
    r1, r2, rl = [], [], []
    for item in SUMMARIZATION_DATASET:
        pred_summary, method = document_analyzer.summarize(item["text"], max_sentences=2)
        scores = scorer.score(item["reference"], pred_summary)
        r1.append(scores["rouge1"].fmeasure)
        r2.append(scores["rouge2"].fmeasure)
        rl.append(scores["rougeL"].fmeasure)
    return {
        "samples": len(SUMMARIZATION_DATASET),
        "rouge1_f1": round(float(np.mean(r1)), 4),
        "rouge2_f1": round(float(np.mean(r2)), 4),
        "rougeL_f1": round(float(np.mean(rl)), 4),
    }


def evaluate_retrieval(tmp_dir: Path, k: int = 3) -> Dict[str, Any]:
    store = FaissVectorStore(index_dir=tmp_dir / "eval_faiss")
    corpus = [
        (1, "contract.pdf", [(1, "The indemnification cap is $500,000 and governing law is New York."), (2, "Payment terms are Net 30 days from invoice receipt.")]),
        (2, "research.pdf", [(1, "Our transformer model achieved 93.5% accuracy on the benchmark dataset."), (2, "Ablation studies confirm that BM25 reranking improves MRR.")]),
    ]
    for doc_id, fname, pages in corpus:
        chunks = chunk_pages(pages, target_words=40, overlap_words=5)
        store.add_document_chunks(
            doc_id,
            fname,
            [{"chunk_index": c.chunk_index, "page_number": c.page_number, "section_title": c.section_title, "content": c.content} for c in chunks],
        )

    queries = [
        ("What is the indemnification cap?", 1, 1),
        ("What accuracy did the transformer model achieve?", 2, 1),
        ("What are the payment terms?", 1, 2),
    ]
    recalls, precisions, mrrs, ndcgs = [], [], [], []
    for q, target_doc, target_page in queries:
        hits = store.search(q, top_k=k)
        rels = [1 if (h.document_id == target_doc and h.page_number == target_page) else 0 for h in hits]
        recalls.append(1.0 if sum(rels) > 0 else 0.0)
        precisions.append(sum(rels) / k)
        rr = 0.0
        for rank, rel in enumerate(rels, start=1):
            if rel == 1:
                rr = 1.0 / rank
                break
        mrrs.append(rr)
        dcg = sum(rel / math.log2(rank + 1) for rank, rel in enumerate(rels, start=1))
        idcg = 1.0 / math.log2(2)
        ndcgs.append(dcg / idcg)

    return {
        "k": k,
        "queries": len(queries),
        f"recall@{k}": round(float(np.mean(recalls)), 4),
        f"precision@{k}": round(float(np.mean(precisions)), 4),
        "mrr": round(float(np.mean(mrrs)), 4),
        f"ndcg@{k}": round(float(np.mean(ndcgs)), 4),
    }


def evaluate_ocr() -> Dict[str, Any]:
    gt_text = "INVOICE TOTAL $4,500 DUE 2026-05-01"
    img = Image.new("RGB", (600, 120), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((20, 45), gt_text, fill=(0, 0, 0))
    buf = io.BytesIO()
    img.save(buf, format="PNG")

    t0 = time.perf_counter()
    res = ocr_engine.run_ocr_on_image_bytes(buf.getvalue())
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    dist = _levenshtein(gt_text.lower(), res.text.lower())
    cer = round(dist / max(len(gt_text), 1), 4)
    return {
        "engine": res.engine,
        "ground_truth": gt_text,
        "ocr_output": res.text,
        "cer": cer,
        "ocr_confidence": res.confidence,
        "latency_ms": latency_ms,
    }


def run_all_evaluations() -> Dict[str, Any]:
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        report = {
            "classification": evaluate_classification(),
            "ner": evaluate_ner(),
            "summarization": evaluate_summarization(),
            "information_retrieval": evaluate_retrieval(Path(td), k=3),
            "ocr": evaluate_ocr(),
        }
    return report


if __name__ == "__main__":
    results = run_all_evaluations()
    print(json.dumps(results, indent=2))
