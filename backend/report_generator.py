"""Exportable AI Report Generator (PDF via ReportLab and DOCX via python-docx)."""
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from docx import Document as DocxDocument
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from backend.config import settings


def _safe_xml(text: str) -> str:
    return (
        str(text or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def generate_pdf_report(doc_data: Dict[str, Any], entities: List[Dict[str, Any]]) -> Path:
    """Generate a structured professional PDF intelligence report."""
    out_name = f"report_doc{doc_data['id']}_{uuid.uuid4().hex[:8]}.pdf"
    out_path = settings.EXPORT_DIR / out_name

    pdf = SimpleDocTemplate(str(out_path), pagesize=letter, topMargin=45, bottomMargin=45)
    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("DocuH1", parent=styles["Heading1"], textColor=colors.HexColor("#1e293b"), spaceAfter=10)
    h2 = ParagraphStyle("DocuH2", parent=styles["Heading2"], textColor=colors.HexColor("#334155"), spaceBefore=12, spaceAfter=6)
    body = ParagraphStyle("DocuBody", parent=styles["BodyText"], fontSize=10, leading=14, textColor=colors.HexColor("#1f2937"))

    story: List[Any] = []
    story.append(Paragraph(f"DocuIntel AI Analysis Report", h1))
    story.append(Paragraph(f"<b>Document:</b> {_safe_xml(doc_data['filename'])}", body))
    story.append(
        Paragraph(
            f"<b>Category:</b> {_safe_xml(doc_data.get('category', 'Unclassified'))} "
            f"(Confidence: {round(float(doc_data.get('category_confidence', 0)) * 100, 1)}%) | "
            f"<b>Pages:</b> {doc_data.get('page_count', 0)} | <b>Words:</b> {doc_data.get('word_count', 0)}",
            body,
        )
    )
    story.append(Paragraph(f"<b>Generated:</b> {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}", body))
    story.append(Spacer(1, 10))

    # Executive Summary
    story.append(Paragraph("Executive Summary", h2))
    story.append(Paragraph(_safe_xml(doc_data.get("summary") or "No summary available."), body))

    # Key Findings
    findings = doc_data.get("key_findings") or []
    if findings:
        story.append(Paragraph("Important Findings", h2))
        for f in findings:
            story.append(Paragraph(f"• {_safe_xml(f)}", body))

    # Key Dates & Financial Info
    dates = [e for e in entities if e["entity_type"] in {"DATE", "DEADLINE"}]
    if dates:
        story.append(Paragraph("Key Dates & Deadlines", h2))
        for d in dates[:15]:
            story.append(Paragraph(f"• <b>[{d['entity_type']}]</b> {_safe_xml(d['value'])} (Page {d['page_number']})", body))

    money = [e for e in entities if e["entity_type"] == "MONEY"]
    if money:
        story.append(Paragraph("Financial Information", h2))
        for m in money[:15]:
            story.append(Paragraph(f"• {_safe_xml(m['value'])} (Page {m['page_number']}): <i>{_safe_xml(m.get('source_excerpt', '')[:120])}</i>", body))

    # Risk Indicators
    risks = doc_data.get("risks") or []
    if risks:
        story.append(Paragraph("Risk Indicators", h2))
        for r in risks[:10]:
            story.append(Paragraph(f"• <b>[{_safe_xml(r.get('severity', '').upper())}] {_safe_xml(r.get('risk_type'))}</b> (Page {r.get('page_number')}): {_safe_xml(r.get('excerpt', '')[:140])}", body))

    # Entities Table
    if entities:
        story.append(Paragraph("Extracted Entities (Top 25)", h2))
        table_data = [["Type", "Value", "Page", "Confidence"]]
        for e in entities[:25]:
            table_data.append([
                _safe_xml(e["entity_type"]),
                _safe_xml(e["value"][:55]),
                str(e["page_number"]),
                f"{round(float(e.get('confidence', 0)) * 100)}%",
            ])
        tbl = Table(table_data, colWidths=[110, 260, 50, 75])
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ]
            )
        )
        story.append(tbl)

    pdf.build(story)
    return out_path


def generate_docx_report(doc_data: Dict[str, Any], entities: List[Dict[str, Any]]) -> Path:
    """Generate a structured professional DOCX intelligence report."""
    out_name = f"report_doc{doc_data['id']}_{uuid.uuid4().hex[:8]}.docx"
    out_path = settings.EXPORT_DIR / out_name

    doc = DocxDocument()
    doc.add_heading("DocuIntel AI Analysis Report", level=0)
    doc.add_paragraph(f"Document: {doc_data['filename']}")
    doc.add_paragraph(
        f"Category: {doc_data.get('category', 'Unclassified')} | "
        f"Pages: {doc_data.get('page_count', 0)} | Words: {doc_data.get('word_count', 0)}"
    )
    doc.add_paragraph(f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}")

    doc.add_heading("Executive Summary", level=1)
    doc.add_paragraph(doc_data.get("summary") or "No summary available.")

    findings = doc_data.get("key_findings") or []
    if findings:
        doc.add_heading("Important Findings", level=1)
        for f in findings:
            doc.add_paragraph(f, style="List Bullet")

    dates = [e for e in entities if e["entity_type"] in {"DATE", "DEADLINE"}]
    if dates:
        doc.add_heading("Key Dates & Deadlines", level=1)
        for d in dates[:15]:
            doc.add_paragraph(f"[{d['entity_type']}] {d['value']} (Page {d['page_number']})", style="List Bullet")

    money = [e for e in entities if e["entity_type"] == "MONEY"]
    if money:
        doc.add_heading("Financial Information", level=1)
        for m in money[:15]:
            doc.add_paragraph(f"{m['value']} (Page {m['page_number']}) — {m.get('source_excerpt', '')[:120]}", style="List Bullet")

    risks = doc_data.get("risks") or []
    if risks:
        doc.add_heading("Risk Indicators", level=1)
        for r in risks[:10]:
            doc.add_paragraph(
                f"[{r.get('severity', '').upper()}] {r.get('risk_type')} (Page {r.get('page_number')}): {r.get('excerpt', '')[:160]}",
                style="List Bullet",
            )

    if entities:
        doc.add_heading("Extracted Entities & Source References", level=1)
        table = doc.add_table(rows=1, cols=4)
        hdr = table.rows[0].cells
        hdr[0].text = "Type"
        hdr[1].text = "Value"
        hdr[2].text = "Page"
        hdr[3].text = "Source Excerpt"
        for e in entities[:30]:
            row = table.add_row().cells
            row[0].text = str(e["entity_type"])
            row[1].text = str(e["value"][:80])
            row[2].text = str(e["page_number"])
            row[3].text = str(e.get("source_excerpt", "")[:120])

    doc.save(str(out_path))
    return out_path
