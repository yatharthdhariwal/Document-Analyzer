# DocuIntel REST API Reference (For Custom UI Integration)

Base URL: `http://127.0.0.1:8001` (or `/api` via Vite proxy). Interactive Swagger docs: `http://127.0.0.1:8001/docs`.

---

## 1. Document Upload, Extraction & Management
- **`POST /api/documents/upload?sync=true`** (`multipart/form-data`, `files[]`)
  - Supports `.pdf` (digital & scanned auto-OCR), `.docx`, `.txt`, `.md`, `.csv`, `.xlsx`, `.pptx`, `.png`, `.jpg`, `.jpeg`.
- **`GET /api/documents`** (`?category=&search=&status=`) — List all workspace documents.
- **`GET /api/documents/{id}`** — Get document metadata, classification, summary, key findings, keywords, structure, clauses, and risks.
- **`GET /api/documents/{id}/pages`** — Get page-by-page extracted text, OCR flags/confidence, and extracted tables.
- **`GET /api/documents/{id}/download`** — Download the original uploaded file.
- **`GET /api/documents/{id}/search?q=...`** — In-document search (`Ctrl+F`) returning per-page match offsets and snippets.
- **`POST /api/documents/{id}/append-text`** (`{ text, as_new_page }`) — Add more text to an existing document and re-index FAISS/NER.
- **`POST /api/documents/{id}/summarize`** — Generate/refresh structured summary.
- **`DELETE /api/documents/{id}`** — Delete document and remove vectors from FAISS.

## 2. Chat, Copilot & Quick AI Actions
- **`POST /api/chat`** (`{ question, document_ids?, session_id?, top_k? }`)
  - Citation-grounded multi-document RAG chat with retrieval relevance scores.
- **`POST /api/ai/action`** (`{ action, document_ids?, selected_text?, question? }`)
  - `action` values:
    - `"summarize"` — Single/multi-doc or selected-text summary
    - `"compare"` — Multi-doc comparison
    - `"key_points"` — Key findings & extracted entities
    - `"exec_brief"` — Structured Executive Brief
    - `"conflicts"` — Cross-document contradictions or internal risk scan
    - `"explain"` — Plain-language explanation of selected passage
    - `"ask"` — Contextual Q&A scoped to selected passage
- **`GET /api/chat/sessions`** — List chat sessions.
- **`GET /api/chat/sessions/{id}`** — Load full conversation history.
- **`GET /api/chat/sessions/{id}/export`** — Export conversation as a `.md` Markdown file.
- **`DELETE /api/chat/sessions/{id}`** — Clear/delete a conversation session.

## 3. Comparison, Entities, Analytics & Reports
- **`POST /api/compare`** (`{ doc_a_id, doc_b_id }`) — Semantic/lexical similarity, section diffs, date/money shifts, contradictions.
- **`GET /api/entities`** (`?document_id=&entity_type=&search=`) — List extracted entities.
- **`GET /api/entities/export?format=json|csv`** — Export extracted entities.
- **`GET /api/analytics`** — Library-wide statistics, category/entity distributions, latencies.
- **`POST /api/reports/generate`** (`{ document_id, format: "pdf" | "docx" }`) — Generate downloadable AI report.
- **`GET /api/reports/{id}/download`** — Download generated PDF/DOCX report.
