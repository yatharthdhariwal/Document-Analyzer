"""Unified multi-format document extraction pipeline."""
import csv
import io
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

import fitz  # PyMuPDF
import openpyxl
import pdfplumber
from docx import Document as DocxDocument
from pptx import Presentation

from backend.logging_config import logger
from document_processing.ocr_engine import ocr_engine


@dataclass
class ExtractedPage:
    page_number: int
    text: str
    ocr_used: bool = False
    ocr_confidence: Optional[float] = None
    tables: List[List[List[str]]] = field(default_factory=list)
    char_count: int = 0


@dataclass
class ExtractedDocument:
    pages: List[ExtractedPage]
    metadata: Dict[str, Any]
    total_text: str
    page_count: int
    word_count: int
    char_count: int
    ocr_used: bool
    avg_ocr_confidence: Optional[float]


def _format_table_as_text(table: List[List[str]]) -> str:
    if not table:
        return ""
    lines = []
    for row in table:
        cleaned = [str(cell or "").replace("\n", " ").strip() for cell in row]
        if any(cleaned):
            lines.append(" | ".join(cleaned))
    return "\n".join(lines)


def _extract_pdf(file_path: Path) -> ExtractedDocument:
    pages: List[ExtractedPage] = []
    ocr_confs: List[float] = []
    any_ocr = False

    # Open with PyMuPDF for fast text + image rendering
    fitz_doc = fitz.open(str(file_path))
    raw_meta = fitz_doc.metadata or {}
    metadata = {
        "title": raw_meta.get("title") or "",
        "author": raw_meta.get("author") or "",
        "subject": raw_meta.get("subject") or "",
        "creator": raw_meta.get("creator") or "",
        "creation_date": raw_meta.get("creationDate") or "",
        "page_count": len(fitz_doc),
    }

    # Extract tables per page with pdfplumber
    tables_by_page: Dict[int, List[List[List[str]]]] = {}
    try:
        with pdfplumber.open(str(file_path)) as plumber_pdf:
            for idx, p_page in enumerate(plumber_pdf.pages, start=1):
                extracted_tables = p_page.extract_tables() or []
                clean_tables: List[List[List[str]]] = []
                for tbl in extracted_tables:
                    cleaned_rows = [
                        [str(cell or "").strip() for cell in row]
                        for row in tbl
                        if row and any(str(c or "").strip() for c in row)
                    ]
                    if cleaned_rows:
                        clean_tables.append(cleaned_rows)
                tables_by_page[idx] = clean_tables
    except Exception as exc:
        logger.warning(f"pdfplumber table extraction warning: {exc}")

    for idx in range(len(fitz_doc)):
        page_num = idx + 1
        fitz_page = fitz_doc[idx]
        text = (fitz_page.get_text("text") or "").strip()
        page_tables = tables_by_page.get(page_num, [])

        # Automatic scanned-page detection:
        # If very little selectable text is present, render at 200 DPI and run OCR
        non_ws_len = len("".join(text.split()))
        page_ocr_used = False
        page_ocr_conf: Optional[float] = None

        if non_ws_len < 30:
            has_visuals = bool(fitz_page.get_images(full=True)) or bool(fitz_page.get_drawings()) or non_ws_len == 0
            if has_visuals:
                pix = fitz_page.get_pixmap(dpi=200)
                ocr_res = ocr_engine.run_ocr_on_image_bytes(pix.tobytes("png"))
                if ocr_res.text:
                    text = ocr_res.text
                    page_ocr_used = True
                    any_ocr = True
                    page_ocr_conf = ocr_res.confidence
                    if page_ocr_conf is not None:
                        ocr_confs.append(page_ocr_conf)

        # Append table text if not already represented clearly
        if page_tables:
            table_texts = [_format_table_as_text(t) for t in page_tables]
            table_block = "\n\n[Extracted Table]\n" + "\n---\n".join(t for t in table_texts if t)
            if table_block.strip() and table_texts[0] not in text:
                text = f"{text}\n{table_block}".strip()

        pages.append(
            ExtractedPage(
                page_number=page_num,
                text=text,
                ocr_used=page_ocr_used,
                ocr_confidence=page_ocr_conf,
                tables=page_tables,
                char_count=len(text),
            )
        )

    fitz_doc.close()

    total_text = "\n\n".join(p.text for p in pages if p.text).strip()
    word_count = len(total_text.split()) if total_text else 0
    avg_ocr_conf = round(sum(ocr_confs) / len(ocr_confs), 4) if ocr_confs else None

    return ExtractedDocument(
        pages=pages,
        metadata=metadata,
        total_text=total_text,
        page_count=len(pages),
        word_count=word_count,
        char_count=len(total_text),
        ocr_used=any_ocr,
        avg_ocr_confidence=avg_ocr_conf,
    )


def _extract_docx(file_path: Path) -> ExtractedDocument:
    doc = DocxDocument(str(file_path))
    props = doc.core_properties
    metadata = {
        "title": props.title or "",
        "author": props.author or "",
        "subject": props.subject or "",
        "created": props.created.isoformat() if props.created else "",
    }

    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    tables: List[List[List[str]]] = []
    for tbl in doc.tables:
        rows = []
        for row in tbl.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                rows.append(cells)
        if rows:
            tables.append(rows)

    # Group paragraphs into logical pages (~450 words per page) for consistent page-wise UX
    pages: List[ExtractedPage] = []
    current_lines: List[str] = []
    current_words = 0
    page_num = 1

    for para in paragraphs:
        current_lines.append(para)
        current_words += len(para.split())
        if current_words >= 450:
            page_text = "\n\n".join(current_lines)
            pages.append(ExtractedPage(page_number=page_num, text=page_text, char_count=len(page_text)))
            page_num += 1
            current_lines = []
            current_words = 0

    if current_lines or not pages:
        page_text = "\n\n".join(current_lines)
        pages.append(ExtractedPage(page_number=page_num, text=page_text, char_count=len(page_text)))

    if tables and pages:
        table_block = "\n\n[Extracted Tables]\n" + "\n---\n".join(_format_table_as_text(t) for t in tables)
        pages[-1].tables = tables
        pages[-1].text = (pages[-1].text + "\n" + table_block).strip()
        pages[-1].char_count = len(pages[-1].text)

    total_text = "\n\n".join(p.text for p in pages if p.text).strip()
    metadata["page_count"] = len(pages)
    return ExtractedDocument(
        pages=pages,
        metadata=metadata,
        total_text=total_text,
        page_count=len(pages),
        word_count=len(total_text.split()) if total_text else 0,
        char_count=len(total_text),
        ocr_used=False,
        avg_ocr_confidence=None,
    )


def _extract_pptx(file_path: Path) -> ExtractedDocument:
    prs = Presentation(str(file_path))
    pages: List[ExtractedPage] = []
    for idx, slide in enumerate(prs.slides, start=1):
        texts: List[str] = []
        slide_tables: List[List[List[str]]] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                txt = "\n".join(p.text.strip() for p in shape.text_frame.paragraphs if p.text.strip())
                if txt:
                    texts.append(txt)
            if shape.has_table:
                tbl = []
                for row in shape.table.rows:
                    cells = [c.text.strip() for c in row.cells]
                    if any(cells):
                        tbl.append(cells)
                if tbl:
                    slide_tables.append(tbl)
                    texts.append(_format_table_as_text(tbl))

        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                texts.append(f"[Speaker Notes]\n{notes}")

        slide_text = "\n\n".join(texts).strip()
        pages.append(
            ExtractedPage(
                page_number=idx,
                text=slide_text,
                tables=slide_tables,
                char_count=len(slide_text),
            )
        )

    if not pages:
        pages.append(ExtractedPage(page_number=1, text="", char_count=0))

    total_text = "\n\n".join(p.text for p in pages if p.text).strip()
    return ExtractedDocument(
        pages=pages,
        metadata={"page_count": len(pages), "slide_count": len(pages)},
        total_text=total_text,
        page_count=len(pages),
        word_count=len(total_text.split()) if total_text else 0,
        char_count=len(total_text),
        ocr_used=False,
        avg_ocr_confidence=None,
    )


def _extract_xlsx(file_path: Path) -> ExtractedDocument:
    wb = openpyxl.load_workbook(str(file_path), data_only=True, read_only=True)
    pages: List[ExtractedPage] = []
    for idx, sheet_name in enumerate(wb.sheetnames, start=1):
        ws = wb[sheet_name]
        rows: List[List[str]] = []
        for row in ws.iter_rows(values_only=True):
            cleaned = [str(c).strip() if c is not None else "" for c in row]
            if any(cleaned):
                rows.append(cleaned)
        sheet_text = f"[Sheet: {sheet_name}]\n" + _format_table_as_text(rows)
        pages.append(
            ExtractedPage(
                page_number=idx,
                text=sheet_text.strip(),
                tables=[rows] if rows else [],
                char_count=len(sheet_text.strip()),
            )
        )
    wb.close()
    if not pages:
        pages.append(ExtractedPage(page_number=1, text="", char_count=0))
    total_text = "\n\n".join(p.text for p in pages if p.text).strip()
    return ExtractedDocument(
        pages=pages,
        metadata={"page_count": len(pages), "sheets": wb.sheetnames},
        total_text=total_text,
        page_count=len(pages),
        word_count=len(total_text.split()) if total_text else 0,
        char_count=len(total_text),
        ocr_used=False,
        avg_ocr_confidence=None,
    )


def _decode_text_bytes(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _extract_csv(file_path: Path) -> ExtractedDocument:
    raw = file_path.read_bytes()
    decoded = _decode_text_bytes(raw)
    reader = csv.reader(io.StringIO(decoded))
    rows = [row for row in reader if any(c.strip() for c in row)]
    text = _format_table_as_text(rows)
    page = ExtractedPage(
        page_number=1,
        text=text,
        tables=[rows] if rows else [],
        char_count=len(text),
    )
    return ExtractedDocument(
        pages=[page],
        metadata={"page_count": 1, "row_count": len(rows)},
        total_text=text,
        page_count=1,
        word_count=len(text.split()) if text else 0,
        char_count=len(text),
        ocr_used=False,
        avg_ocr_confidence=None,
    )


def _extract_txt(file_path: Path) -> ExtractedDocument:
    decoded = _decode_text_bytes(file_path.read_bytes()).strip()
    # Split long plain text into ~3000 char logical pages
    pages: List[ExtractedPage] = []
    if not decoded:
        pages.append(ExtractedPage(page_number=1, text="", char_count=0))
    else:
        chunk_size = 3000
        for i in range(0, len(decoded), chunk_size):
            part = decoded[i : i + chunk_size]
            pages.append(ExtractedPage(page_number=len(pages) + 1, text=part, char_count=len(part)))

    return ExtractedDocument(
        pages=pages,
        metadata={"page_count": len(pages)},
        total_text=decoded,
        page_count=len(pages),
        word_count=len(decoded.split()) if decoded else 0,
        char_count=len(decoded),
        ocr_used=False,
        avg_ocr_confidence=None,
    )


def _extract_image(file_path: Path) -> ExtractedDocument:
    img_bytes = file_path.read_bytes()
    ocr_res = ocr_engine.run_ocr_on_image_bytes(img_bytes)
    text = ocr_res.text.strip()
    page = ExtractedPage(
        page_number=1,
        text=text,
        ocr_used=True,
        ocr_confidence=ocr_res.confidence,
        char_count=len(text),
    )
    return ExtractedDocument(
        pages=[page],
        metadata={"page_count": 1, "ocr_engine": ocr_res.engine},
        total_text=text,
        page_count=1,
        word_count=len(text.split()) if text else 0,
        char_count=len(text),
        ocr_used=True,
        avg_ocr_confidence=ocr_res.confidence,
    )


def extract_document(file_path: Path, file_type: str) -> ExtractedDocument:
    """Route document to the appropriate format extractor."""
    ft = file_type.lower().lstrip(".")
    if ft == "pdf":
        return _extract_pdf(file_path)
    if ft == "docx":
        return _extract_docx(file_path)
    if ft == "pptx":
        return _extract_pptx(file_path)
    if ft == "xlsx":
        return _extract_xlsx(file_path)
    if ft == "csv":
        return _extract_csv(file_path)
    if ft in {"txt", "md"}:
        return _extract_txt(file_path)
    if ft in {"png", "jpg", "jpeg"}:
        return _extract_image(file_path)
    raise ValueError(f"Unsupported file type: {file_type}")
