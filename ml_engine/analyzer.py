"""NLP Document Analyzer: Summarization, Keywords/Topics, Structure, Clauses, and Risk Indicators."""
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from backend.config import settings
from backend.logging_config import logger


@dataclass
class AnalysisResult:
    summary: str
    summary_method: str
    key_findings: List[str]
    keywords: List[Dict[str, Any]]
    topics: List[Dict[str, Any]]
    structure: List[Dict[str, Any]]
    clauses: List[Dict[str, Any]]
    risks: List[Dict[str, Any]]


CLAUSE_PATTERNS = [
    ("Indemnification", r"\bindemnif(?:y|ication|ied)\b", "high"),
    ("Limitation of Liability", r"\blimitation of liability\b|\bliability cap\b|\bmaximum liability\b", "high"),
    ("Termination", r"\btermination\b|\bterminate this agreement\b|\bnotice of termination\b", "medium"),
    ("Confidentiality / NDA", r"\bconfidential(?:ity)?\b|\bnon-disclosure\b|\bproprietary information\b", "medium"),
    ("Governing Law & Jurisdiction", r"\bgoverning law\b|\bjurisdiction\b|\barbitration\b", "low"),
    ("Force Majeure", r"\bforce majeure\b|\bact of god\b", "low"),
    ("Intellectual Property", r"\bintellectual property\b|\bpatent\b|\bcopyright\b|\bwork for hire\b", "medium"),
    ("Payment & Late Penalty", r"\bpayment terms\b|\blate fee\b|\binterest rate\b|\boverdue\b|\bnet \d+\b", "medium"),
    ("Data Privacy & Compliance", r"\bgdpr\b|\bhipaa\b|\bdata protection\b|\bpersonal data\b|\bsoc\s*2\b", "high"),
    ("Non-Compete / Exclusivity", r"\bnon-compete\b|\bexclusivity\b|\brestrictive covenant\b", "high"),
]

RISK_PATTERNS = [
    ("Unlimited Liability Exposure", r"\bunlimited liability\b|\bno cap on liability\b", "high"),
    ("Auto-Renewal Lock-in", r"\bautomatically renew\b|\bauto-renewal\b|\bevergreen\b", "medium"),
    ("Unilateral Modification", r"\bsole discretion\b|\bmodify at any time without notice\b", "high"),
    ("Penalty / Liquidated Damages", r"\bpenalt(?:y|ies)\b|\bliquidated damages\b|\bforfeit\b", "high"),
    ("Short Cure / Notice Window", r"\bwithin (?:3|5|7) days\b|\bimmediate termination\b", "medium"),
    ("Data Breach / Compliance Risk", r"\bbreach\b|\bunauthorized access\b|\bnon-compliance\b", "medium"),
    ("Financial Deficit / Loss Indicator", r"\bnet loss\b|\boperating loss\b|\bdefault\b|\binsolvency\b", "high"),
]


class DocumentAnalyzer:
    """Provides summarization, keyword/topic extraction, structure detection, and clause/risk analysis."""

    def __init__(self) -> None:
        self._hf_summarizer = None
        self._hf_checked = False

    def _get_hf_summarizer(self):
        if not settings.USE_TRANSFORMER_MODELS:
            return None
        if not self._hf_checked:
            self._hf_checked = True
            try:
                from transformers import pipeline
                self._hf_summarizer = pipeline(
                    "summarization",
                    model=settings.SUMMARIZATION_MODEL,
                    device=-1,
                )
                logger.info(f"Loaded Hugging Face summarizer: {settings.SUMMARIZATION_MODEL}")
            except Exception as exc:
                logger.info(f"HF transformer summarizer not loaded (using LexRank extractive fallback): {exc}")
                self._hf_summarizer = None
        return self._hf_summarizer

    @staticmethod
    def _split_sentences(text: str) -> List[str]:
        raw = re.split(r"(?<=[.!?])\s+|\n{2,}", text.strip())
        sentences = []
        for s in raw:
            clean = " ".join(s.split()).strip()
            if len(clean) >= 25 and not clean.startswith("[Extracted"):
                sentences.append(clean)
        return sentences

    def summarize_extractive_lexrank(self, text: str, max_sentences: int = 5) -> str:
        """Graph-based LexRank + position-weighted extractive summarization with deduplication."""
        sentences = self._split_sentences(text)
        if not sentences:
            return text[:400].strip() if text else ""
        if len(sentences) <= max_sentences:
            return " ".join(sentences)

        # Deduplicate near-identical sentences before scoring
        unique_sents: List[str] = []
        seen_sigs = set()
        for s in sentences[:120]:
            sig = re.sub(r"\W+", "", s.lower())[:60]
            if sig and sig not in seen_sigs:
                seen_sigs.add(sig)
                unique_sents.append(s)

        if len(unique_sents) <= max_sentences:
            return " ".join(unique_sents)

        vec = TfidfVectorizer(stop_words="english", max_features=3000)
        try:
            tfidf = vec.fit_transform(unique_sents)
        except ValueError:
            return " ".join(unique_sents[:max_sentences])

        sim_matrix = cosine_similarity(tfidf)
        np.fill_diagonal(sim_matrix, 0.0)

        scores = np.ones(len(unique_sents)) / len(unique_sents)
        row_sums = sim_matrix.sum(axis=1, keepdims=True)
        row_sums[row_sums == 0] = 1.0
        trans = sim_matrix / row_sums
        for _ in range(15):
            scores = 0.15 / len(unique_sents) + 0.85 * trans.T.dot(scores)

        for idx in range(min(5, len(unique_sents))):
            scores[idx] *= 1.15

        top_indices = sorted(np.argsort(scores)[-max_sentences:].tolist())
        return " ".join(unique_sents[i] for i in top_indices)

    def _synthesize_structured_summary(
        self,
        text: str,
        category: str = "",
        filename: str = "",
        entities: Optional[List[Dict[str, Any]]] = None,
    ) -> str:
        """Build a clear, human-readable overview tailored to the document type."""
        entities = entities or []
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        emails = [e["value"] for e in entities if e.get("entity_type") == "EMAIL"]
        phones = [e["value"] for e in entities if e.get("entity_type") == "PHONE"]
        orgs = list(dict.fromkeys(e["value"] for e in entities if e.get("entity_type") == "ORGANIZATION"))
        money = list(dict.fromkeys(e["value"] for e in entities if e.get("entity_type") == "MONEY"))
        dates = list(dict.fromkeys(e["value"] for e in entities if e.get("entity_type") in {"DATE", "DEADLINE"}))

        if category == "Resume / CV":
            # Detect candidate name from first non-header line or filename
            candidate = ""
            for ln in lines[:5]:
                clean_ln = re.sub(r"^(?:resume|cv|curriculum vitae)[:\-\s]*", "", ln, flags=re.IGNORECASE).strip()
                if 2 <= len(clean_ln.split()) <= 4 and not any(ch in clean_ln for ch in "@|/0123456789"):
                    candidate = clean_ln
                    break
            if not candidate and filename:
                candidate = re.sub(r"[_\-\s]*(?:resume|cv).*$", "", filename.rsplit(".", 1)[0], flags=re.IGNORECASE).strip()

            # Extract Education line(s)
            edu_lines = [
                ln for ln in lines
                if re.search(r"\b(?:B\.Tech|B\.E\.|M\.Tech|B\.Sc|M\.Sc|Bachelor|Master|University|Institute|College|CBSE)\b", ln, re.IGNORECASE)
            ][:3]

            # Extract Skills section snippet
            skill_lines = [
                ln for ln in lines
                if re.search(r"\b(?:Skills|Languages|Frameworks|Tools|Technologies|Core Competencies)\b", ln, re.IGNORECASE)
            ][:3]

            # Extract Project names / highlights
            proj_lines = []
            for idx, ln in enumerate(lines):
                if "|" in ln and len(ln) < 110 and not ln.lower().startswith(("skills", "languages", "web:", "cloud:")):
                    proj_lines.append(ln.split("|")[0].strip())

            parts = [f"This document is the **Resume / CV** of **{candidate or 'the candidate'}**."]
            contact = []
            if emails:
                contact.append(f"Email: {emails[0]}")
            if phones:
                contact.append(f"Phone: {phones[0]}")
            if contact:
                parts.append(f"Contact details: {', '.join(contact)}.")
            if edu_lines:
                parts.append(f"Education: {'; '.join(edu_lines)}.")
            if skill_lines:
                parts.append(f"Key skills & competencies: {' '.join(skill_lines[:2])}.")
            if proj_lines:
                unique_projs = list(dict.fromkeys(proj_lines))[:4]
                parts.append(f"Featured projects/experience: {', '.join(unique_projs)}.")
            return "\n\n".join(parts)

        # Generic document synthesis + LexRank core
        doc_label = category or "Document"
        intro = f"This is a **{doc_label}**"
        if orgs:
            intro += f" involving {', '.join(orgs[:3])}"
        if dates:
            intro += f" (key dates: {', '.join(dates[:3])})"
        if money:
            intro += f" with financial figures including {', '.join(money[:3])}"
        intro += "."

        core = self.summarize_extractive_lexrank(text, max_sentences=4)
        return f"{intro}\n\n{core}"

    def summarize(
        self,
        text: str,
        max_sentences: int = 5,
        category: str = "",
        filename: str = "",
        entities: Optional[List[Dict[str, Any]]] = None,
    ) -> Tuple[str, str]:
        if not text or not text.strip():
            return "No textual content available for summarization.", "empty"

        hf = self._get_hf_summarizer()
        if hf is not None and len(text.split()) > 60:
            try:
                chunk = " ".join(text.split()[:700])
                out = hf(chunk, max_length=180, min_length=45, do_sample=False)
                if out and isinstance(out, list) and out[0].get("summary_text"):
                    return out[0]["summary_text"].strip(), f"transformer:{settings.SUMMARIZATION_MODEL}"
            except Exception as exc:
                logger.warning(f"Transformer summarization failed, falling back to structured summarizer: {exc}")

        return (
            self._synthesize_structured_summary(text, category=category, filename=filename, entities=entities),
            "structured-lexrank",
        )

    def extract_keywords_and_topics(self, text: str, top_k: int = 12) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        if not text or len(text.split()) < 5:
            return [], []

        paragraphs = [p.strip() for p in text.split("\n\n") if len(p.strip()) > 30]
        corpus = paragraphs if len(paragraphs) >= 3 else [text]

        vec = TfidfVectorizer(
            ngram_range=(1, 2),
            stop_words="english",
            max_features=2000,
            sublinear_tf=True,
        )
        try:
            mat = vec.fit_transform(corpus)
        except ValueError:
            return [], []

        feature_names = vec.get_feature_names_out()
        mean_scores = np.asarray(mat.mean(axis=0)).ravel()
        top_idx = np.argsort(mean_scores)[::-1][:top_k]

        keywords = [
            {"term": str(feature_names[i]), "score": round(float(mean_scores[i]), 4)}
            for i in top_idx
            if mean_scores[i] > 0
        ]

        # Build lightweight topic clusters from top unigrams/bigrams
        topics: List[Dict[str, Any]] = []
        if len(keywords) >= 3:
            chunk_size = max(3, len(keywords) // 3)
            for t_idx in range(0, min(len(keywords), 9), chunk_size):
                group = keywords[t_idx : t_idx + chunk_size]
                if group:
                    topics.append(
                        {
                            "topic": f"Topic {len(topics) + 1}: {group[0]['term'].title()}",
                            "terms": [g["term"] for g in group],
                            "weight": round(sum(g["score"] for g in group) / len(group), 4),
                        }
                    )
        return keywords, topics

    def detect_structure(self, pages: List[Tuple[int, str]]) -> List[Dict[str, Any]]:
        headings: List[Dict[str, Any]] = []
        heading_re = re.compile(
            r"^(?:"
            r"(?:#{1,4}\s+.+)"
            r"|(?:\d+(?:\.\d+)*\.?\s+[A-Z][A-Za-z0-9\s,\-:&]{2,70})"
            r"|(?:[A-Z][A-Z0-9\s\-:&]{3,60})"
            r"|(?:(?:Section|Article|Chapter|Part)\s+[A-Z0-9IVX]+[:.\-\s]+.+)"
            r")$"
        )
        seen = set()
        for page_num, text in pages:
            for line in text.splitlines():
                clean = line.strip()
                if 4 <= len(clean) <= 90 and heading_re.match(clean):
                    if clean.lower() not in seen and not clean.endswith("."):
                        seen.add(clean.lower())
                        headings.append({"title": clean.lstrip("# ").strip(), "page_number": page_num})
                        if len(headings) >= 40:
                            return headings
        return headings

    def extract_key_findings(self, text: str, max_findings: int = 5) -> List[str]:
        sentences = self._split_sentences(text)
        if not sentences:
            return []
        signal_words = (
            "conclude", "finding", "result", "increase", "decrease", "total", "revenue",
            "recommend", "significant", "percent", "%", "risk", "critical", "demonstrate",
            "propose", "achieve", "must", "shall", "deadline",
        )
        scored: List[Tuple[float, str]] = []
        for idx, s in enumerate(sentences[:150]):
            low = s.lower()
            hit_count = sum(1 for w in signal_words if w in low)
            has_num = 1.0 if re.search(r"\d+(?:\.\d+)?%?", s) else 0.0
            score = hit_count * 1.5 + has_num + (0.3 if idx < 10 else 0.0)
            if score > 0:
                scored.append((score, s))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [s for _, s in scored[:max_findings]]

    def detect_clauses_and_risks(
        self, pages: List[Tuple[int, str]]
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        clauses: List[Dict[str, Any]] = []
        risks: List[Dict[str, Any]] = []
        seen_clauses = set()
        seen_risks = set()

        for page_num, text in pages:
            sentences = self._split_sentences(text)
            for sent in sentences:
                for label, pattern, severity in CLAUSE_PATTERNS:
                    if re.search(pattern, sent, re.IGNORECASE):
                        key = (label, page_num)
                        if key not in seen_clauses:
                            seen_clauses.add(key)
                            clauses.append(
                                {
                                    "clause_type": label,
                                    "importance": severity,
                                    "page_number": page_num,
                                    "excerpt": sent[:300],
                                }
                            )
                for label, pattern, severity in RISK_PATTERNS:
                    if re.search(pattern, sent, re.IGNORECASE):
                        key = (label, page_num)
                        if key not in seen_risks:
                            seen_risks.add(key)
                            risks.append(
                                {
                                    "risk_type": label,
                                    "severity": severity,
                                    "page_number": page_num,
                                    "excerpt": sent[:300],
                                }
                            )

        return clauses[:25], risks[:25]

    def analyze(
        self,
        pages: List[Tuple[int, str]],
        full_text: str,
        category: str = "",
        filename: str = "",
        entities: Optional[List[Dict[str, Any]]] = None,
    ) -> AnalysisResult:
        summary, summary_method = self.summarize(
            full_text,
            category=category,
            filename=filename,
            entities=entities,
        )
        key_findings = self.extract_key_findings(full_text)
        keywords, topics = self.extract_keywords_and_topics(full_text)
        structure = self.detect_structure(pages)
        clauses, risks = self.detect_clauses_and_risks(pages)
        return AnalysisResult(
            summary=summary,
            summary_method=summary_method,
            key_findings=key_findings,
            keywords=keywords,
            topics=topics,
            structure=structure,
            clauses=clauses,
            risks=risks,
        )


document_analyzer = DocumentAnalyzer()
