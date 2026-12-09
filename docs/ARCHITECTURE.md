# DocuIntel — System Architecture

## 1. High-Level Overview
DocuIntel is a modular, production-style Document Intelligence & Analysis Platform built with a decoupled FastAPI backend, Python ML/NLP/RAG engines, SQLAlchemy persistence, FAISS vector indexing, and a React + TypeScript + Tailwind CSS frontend.

```
┌──────────────────────────────────────────────────────────────────────┐
│                   React + TypeScript + Vite Frontend                 │
│  Dashboard │ Library │ Upload │ 3-Panel Workspace │ RAG Chat │ Diff  │
└───────────────────────────────────┬──────────────────────────────────┘
                                    │ REST API (/api/*)
┌───────────────────────────────────▼──────────────────────────────────┐
│                       FastAPI Backend (backend/)                     │
│  Auth (JWT) │ Validation │ Background Pipeline │ Reports │ Analytics │
└──┬────────────────────┬──────────────────────┬────────────────────┬──┘
   │                    │                      │                    │
┌──▼──────────────┐  ┌──▼──────────────┐  ┌────▼────────────┐  ┌────▼───────┐
│ Doc Processing  │  │   ML Engine     │  │   RAG Engine    │  │  Database  │
│ - PyMuPDF       │  │ - TF-IDF + LR   │  │ - Chunker       │  │ - SQLite / │
│ - pdfplumber    │  │ - NER (spaCy +  │  │ - 384-d Dense   │  │   Postgres │
│ - RapidOCR ONNX │  │   Regex/Rules)  │  │ - FAISS Index   │  │            │
│ - DOCX/PPTX/XLS │  │ - LexRank / HF  │  │ - BM25 Reranker │  │            │
└─────────────────┘  └─────────────────┘  └─────────────────┘  └────────────┘
```

## 2. Document Ingestion & OCR Routing
1. **Security Validation (`document_processing/validator.py`)**:
   - Enforces extension allowlist (`.pdf`, `.docx`, `.txt`, `.csv`, `.xlsx`, `.pptx`, `.png`, `.jpg`, `.jpeg`).
   - Verifies file signatures / magic bytes (`%PDF-`, `PK\x03\x04` OOXML ZIP, PNG/JPEG headers, UTF-8/text verification).
   - Sanitizes filenames and generates UUID-prefixed storage paths to prevent path traversal.
2. **Extraction & Automatic OCR (`document_processing/extractor.py`, `ocr_engine.py`)**:
   - Digital PDFs are parsed page-by-page via PyMuPDF and tables are extracted via `pdfplumber`.
   - Pages with `< 30` non-whitespace characters and visual elements are automatically rendered at 200 DPI and routed through **RapidOCR (ONNX)** (or Tesseract if configured), reporting real per-box mean OCR confidence.

## 3. NLP, Classification & Information Extraction
- **Classification (`ml_engine/classifier.py`)**: TF-IDF (1-2 ngrams) + calibrated Logistic Regression classifier across 9 document categories.
- **NER & Structured Extraction (`ml_engine/ner_extractor.py`)**: Extracts `PERSON`, `ORGANIZATION`, `EMAIL`, `PHONE`, `DATE`, `DEADLINE`, `MONEY`, `ADDRESS`, `CONTRACT_DURATION`, `OBLIGATION`, and `TECHNICAL_SPEC` with exact page numbers and source excerpts.
- **Analysis (`ml_engine/analyzer.py`)**: LexRank/PageRank-based extractive summarization (with optional Hugging Face BART transformer), TF-IDF keyword/topic extraction, heading/structure detection, and clause/risk pattern detection.

## 4. Hybrid RAG & Prompt Injection Defense
- **Chunking (`rag_engine/chunker.py`)**: Structure-aware overlapping chunker tracking page numbers and section headings.
- **Hybrid Retrieval (`rag_engine/vector_store.py`)**: Combines FAISS `IndexFlatIP` cosine similarity (55%) with `BM25Okapi` lexical scoring (45%), supporting document-level filtering.
- **Prompt Injection Defense (`rag_engine/rag_pipeline.py`)**: Neutralizes override directives inside untrusted document chunks, isolates excerpts in XML delimiters, enforces a minimum relevance threshold (`0.10`), and always returns page-level citations.
