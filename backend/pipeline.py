"""End-to-end document processing pipeline (runs synchronously or in FastAPI BackgroundTasks)."""
import time
from pathlib import Path
from typing import List, Tuple

from backend.logging_config import logger
from database.models import Document, DocumentChunk, DocumentPage, ExtractedEntity
from database.session import SessionLocal
from document_processing.extractor import extract_document
from ml_engine.analyzer import document_analyzer
from ml_engine.classifier import document_classifier
from ml_engine.ner_extractor import ner_extractor
from rag_engine.chunker import chunk_pages
from rag_engine.vector_store import vector_store


def process_document_pipeline(document_id: int) -> None:
    """Execute Extraction -> OCR -> Classification -> NER -> NLP Analysis -> Chunking -> Vector Indexing."""
    db = SessionLocal()
    start_ts = time.perf_counter()
    try:
        doc = db.query(Document).filter(Document.id == document_id).first()
        if not doc:
            return

        doc.status = "processing"
        doc.progress = 10
        doc.status_message = "Extracting text, tables, and running OCR if needed..."
        db.commit()

        extracted = extract_document(Path(doc.file_path), doc.file_type)

        # Persist pages
        db.query(DocumentPage).filter(DocumentPage.document_id == doc.id).delete()
        page_tuples: List[Tuple[int, str]] = []
        for p in extracted.pages:
            db.add(
                DocumentPage(
                    document_id=doc.id,
                    page_number=p.page_number,
                    text_content=p.text,
                    ocr_used=p.ocr_used,
                    ocr_confidence=p.ocr_confidence,
                    tables=p.tables,
                    char_count=p.char_count,
                )
            )
            page_tuples.append((p.page_number, p.text))

        doc.page_count = extracted.page_count
        doc.word_count = extracted.word_count
        doc.char_count = extracted.char_count
        doc.ocr_used = extracted.ocr_used
        doc.ocr_confidence = extracted.avg_ocr_confidence
        doc.doc_metadata = extracted.metadata
        doc.progress = 40
        doc.status_message = "Classifying document and extracting named entities..."
        db.commit()

        # Classification
        cls_res = document_classifier.classify(extracted.total_text, doc.file_type)
        doc.category = cls_res.category
        doc.category_confidence = cls_res.confidence

        # Entity extraction
        db.query(ExtractedEntity).filter(ExtractedEntity.document_id == doc.id).delete()
        entities = ner_extractor.extract_from_pages(page_tuples)
        entity_dicts = []
        for ent in entities:
            db.add(
                ExtractedEntity(
                    document_id=doc.id,
                    entity_type=ent.entity_type,
                    value=ent.value,
                    normalized_value=ent.normalized_value,
                    page_number=ent.page_number,
                    source_excerpt=ent.source_excerpt,
                    confidence=ent.confidence,
                    extraction_method=ent.extraction_method,
                )
            )
            entity_dicts.append({"entity_type": ent.entity_type, "value": ent.value})

        doc.progress = 65
        doc.status_message = "Running summarization, keyword/topic modeling, and clause analysis..."
        db.commit()

        # NLP analysis
        analysis = document_analyzer.analyze(
            page_tuples,
            extracted.total_text,
            category=doc.category or "",
            filename=doc.filename or "",
            entities=entity_dicts,
        )
        doc.summary = analysis.summary
        doc.summary_method = analysis.summary_method
        doc.key_findings = analysis.key_findings
        doc.keywords = analysis.keywords
        doc.topics = analysis.topics
        doc.structure = analysis.structure
        doc.clauses = analysis.clauses
        doc.risks = analysis.risks

        doc.progress = 85
        doc.status_message = "Chunking document and building FAISS semantic vector index..."
        db.commit()

        # Chunking & Vector Indexing
        db.query(DocumentChunk).filter(DocumentChunk.document_id == doc.id).delete()
        chunks = chunk_pages(page_tuples)
        chunk_dicts = []
        for c in chunks:
            db.add(
                DocumentChunk(
                    document_id=doc.id,
                    chunk_index=c.chunk_index,
                    page_number=c.page_number,
                    section_title=c.section_title,
                    content=c.content,
                    token_count=c.token_count,
                    char_start=c.char_start,
                    char_end=c.char_end,
                )
            )
            chunk_dicts.append(
                {
                    "chunk_index": c.chunk_index,
                    "page_number": c.page_number,
                    "section_title": c.section_title,
                    "content": c.content,
                }
            )

        vector_store.add_document_chunks(doc.id, doc.filename, chunk_dicts)

        elapsed_ms = round((time.perf_counter() - start_ts) * 1000.0, 2)
        doc.processing_time_ms = elapsed_ms
        doc.status = "completed"
        doc.progress = 100
        doc.status_message = "Processing complete"
        db.commit()
        logger.info(f"Processed document_id={doc.id} ({doc.file_type}, {doc.page_count} pages) in {elapsed_ms}ms")

    except Exception as exc:
        logger.exception(f"Pipeline failed for document_id={document_id}: {exc}")
        try:
            doc = db.query(Document).filter(Document.id == document_id).first()
            if doc:
                doc.status = "failed"
                doc.progress = 0
                doc.status_message = "Processing failed"
                doc.error_message = str(exc)
                db.commit()
        except Exception:
            pass
    finally:
        db.close()
