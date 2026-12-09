# DocuIntel — AI-Powered Document Intelligence & Analysis Platform

DocuIntel is an enterprise-grade Document Intelligence & Analysis Platform built for multi-format ingestion, automatic OCR, NLP/NER extraction, citation-grounded RAG chat, document comparison, analytics, and PDF/DOCX report generation.

## Key Features
- **Multi-Format Ingestion & Auto-OCR**: Supports PDF (digital & scanned), DOCX, TXT, CSV, XLSX, PPTX, PNG, JPG/JPEG with magic-byte validation and automatic scanned-page OCR routing via RapidOCR (ONNX) / Tesseract.
- **AI Document Understanding**: Automatic document classification, LexRank/Transformer summarization, key findings, topic/keyword extraction, structure detection, and clause/risk identification.
- **Citation-Grounded RAG Chat**: Hybrid FAISS + BM25 retrieval with document-level filtering, prompt-injection defense, hallucination guardrails, and exact page-level source citations.
- **Structured Information Extraction**: Extracts names, emails, phones, dates, deadlines, monetary values, addresses, organizations, obligations, and technical specs with JSON & CSV export.
- **Document Comparison Engine**: Compares two documents across semantic similarity, lexical similarity, missing/added sections, financial/date shifts, and potential contradictions.
- **Analytics & Exportable Reports**: Interactive Recharts analytics dashboard and one-click PDF & DOCX intelligence report generation.

## Project Structure
```
DocAnalyzer/
├── backend/              # FastAPI app, REST routes, auth, pipeline, report generator
├── database/             # SQLAlchemy ORM models & SQLite/PostgreSQL session
├── document_processing/  # Magic-byte validator, multi-format extractor, RapidOCR/Tesseract
├── ml_engine/            # Classifier, NER extractor, LexRank analyzer, comparator
├── rag_engine/           # Semantic chunker, embeddings, FAISS+BM25 vector store, RAG pipeline
├── evaluation/           # Reproducible ML evaluation suite (Accuracy, F1, MRR, NDCG, ROUGE, CER)
├── tests/                # Automated pytest E2E & security test suite
├── frontend/             # React + TypeScript + Vite + Tailwind CSS + Recharts + Framer Motion
├── docs/                 # Architecture & API documentation
├── sample_docs/          # Sample documents for demonstration
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Quick Start (Local Development)

### 1. Backend Setup
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn backend.main:app --reload --port 8000
```
API docs are available at `http://localhost:8000/docs`.

### 2. Frontend Setup
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Docker Compose
```bash
docker-compose up --build
```

## Running Tests & ML Evaluation
```powershell
# Run automated E2E & security tests
.\.venv\Scripts\pytest.exe -v tests/test_docuintel.py

# Run reproducible ML evaluation benchmark
.\.venv\Scripts\python.exe -m evaluation.evaluate
```

## Graceful Fallback Without External API Keys
DocuIntel works **100% locally** even when `OPENAI_API_KEY` is unset:
- Document ingestion, OCR, classification, NER, summarization, comparison, analytics, and PDF/DOCX reports run locally.
- RAG chat automatically uses deterministic grounded extractive synthesis with exact page citations.
- Set `OPENAI_API_KEY` in `.env` (or `LLM_PROVIDER=local` for Ollama/vLLM) to enable generative LLM synthesis.
