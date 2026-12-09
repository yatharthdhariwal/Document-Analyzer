"""Intelligent structured & named entity extraction (spaCy + deterministic patterns)."""
import re
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from backend.logging_config import logger


@dataclass
class EntityRecord:
    entity_type: str
    value: str
    normalized_value: str
    page_number: int
    source_excerpt: str
    confidence: float
    extraction_method: str


# Compiled regex patterns
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(
    r"(?<!\w)(?:\+?\d{1,3}[\s\-.]?)?(?:\(?\d{2,4}\)?[\s\-.]?)\d{3,4}[\s\-.]?\d{3,4}(?!\w)"
)
MONEY_RE = re.compile(
    r"(?:(?:USD|EUR|GBP|INR|CAD|AUD|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?(?:\s*(?:million|billion|thousand|M|B|K))?)"
    r"|(?:[$€£₹]\s*[\d,]+(?:\.\d{1,2})?(?:\s*(?:million|billion|thousand|M|B|K))?)",
    re.IGNORECASE,
)
DATE_RE = re.compile(
    r"\b(?:"
    r"\d{4}[-/]\d{1,2}[-/]\d{1,2}"
    r"|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}"
    r"|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
    r"\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{2,4}"
    r"|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
    r",?\s+\d{2,4}"
    r")\b",
    re.IGNORECASE,
)
ORG_SUFFIX_RE = re.compile(
    r"\b([A-Z][A-Za-z0-9&.\-]*(?:\s+[A-Z][A-Za-z0-9&.\-]*){0,4}\s+"
    r"(?:Inc\.?|Corp\.?|Corporation|LLC|Ltd\.?|Limited|LLP|GmbH|Pvt\.?\s*Ltd\.?|"
    r"Technologies|Systems|Solutions|Group|Holdings|Bank|University|Institute|Labs?))\b"
)
ADDRESS_RE = re.compile(
    r"\b\d{1,5}\s+[A-Z][A-Za-z0-9.\s]{2,40}\s+"
    r"(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Way|Suite|Floor)"
    r"(?:[,\s]+[A-Za-z\s]{2,30})?(?:[,\s]+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?",
    re.IGNORECASE,
)
DURATION_RE = re.compile(
    r"\b(?:term\s+of\s+|duration\s+of\s+|period\s+of\s+|for\s+|valid\s+for\s+)?"
    r"(\d+|one|two|three|four|five|six|twelve|twenty-four|thirty-six)"
    r"(?:\s*\(\d+\))?\s+(?:days?|weeks?|months?|years?)\b",
    re.IGNORECASE,
)
TECH_SPEC_RE = re.compile(
    r"\b(?:"
    r"v?\d+\.\d+(?:\.\d+)?(?:\s*(?:API|SDK|TLS|HTTP|REST|GraphQL))?"
    r"|\d+(?:\.\d+)?\s*(?:GHz|MHz|GB|TB|MB|ms|Mbps|Gbps|rps|QPS|% uptime|SLA)"
    r"|(?:ISO|SOC\s*2|HIPAA|GDPR|PCI[\-\s]DSS|AES[\-\s]256|SHA[\-\s]256|OAuth\s*2\.0)"
    r")\b",
    re.IGNORECASE,
)

DEADLINE_KEYWORDS = (
    "deadline",
    "due by",
    "due date",
    "expires on",
    "expiration",
    "no later than",
    "must be submitted",
    "termination date",
    "effective date",
    "payment due",
    "valid until",
)

OBLIGATION_KEYWORDS = (
    "shall ",
    "must ",
    "agrees to ",
    "is required to ",
    "obligated to ",
    "undertakes to ",
    "responsible for ",
)


class NERExtractor:
    """Hybrid spaCy + deterministic regex/contextual entity extractor."""

    def __init__(self) -> None:
        self._nlp = None
        self._spacy_checked = False

    def _get_spacy(self):
        if not self._spacy_checked:
            self._spacy_checked = True
            try:
                import spacy
                for model_name in ("en_core_web_sm", "en_core_web_md"):
                    try:
                        self._nlp = spacy.load(model_name)
                        logger.info(f"Loaded spaCy model: {model_name}")
                        break
                    except OSError:
                        continue
            except Exception:
                self._nlp = None
        return self._nlp

    @staticmethod
    def _get_sentence_excerpt(text: str, start: int, end: int, radius: int = 120) -> str:
        lo = max(0, start - radius)
        hi = min(len(text), end + radius)
        snippet = text[lo:hi].replace("\n", " ").strip()
        if lo > 0:
            snippet = "..." + snippet
        if hi < len(text):
            snippet = snippet + "..."
        return snippet

    def extract_from_pages(self, pages: List[Tuple[int, str]]) -> List[EntityRecord]:
        """Extract deduplicated entities across all (page_number, text) pairs."""
        results: List[EntityRecord] = []
        seen: set = set()
        nlp = self._get_spacy()

        def add_entity(
            etype: str,
            val: str,
            page_num: int,
            excerpt: str,
            conf: float,
            method: str,
        ) -> None:
            clean = " ".join(val.split()).strip(" ,.;:")
            if not clean or len(clean) < 2:
                return
            key = (etype, clean.lower(), page_num)
            if key in seen:
                return
            seen.add(key)
            results.append(
                EntityRecord(
                    entity_type=etype,
                    value=clean,
                    normalized_value=clean.lower(),
                    page_number=page_num,
                    source_excerpt=excerpt[:400],
                    confidence=round(conf, 3),
                    extraction_method=method,
                )
            )

        for page_num, text in pages:
            if not text or not text.strip():
                continue

            # 1. Emails
            for m in EMAIL_RE.finditer(text):
                add_entity("EMAIL", m.group(0), page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.99, "regex")

            # 2. Phones (filter out pure dates or short numbers)
            for m in PHONE_RE.finditer(text):
                raw_ph = m.group(0).strip()
                digits = re.sub(r"\D", "", raw_ph)
                if 8 <= len(digits) <= 15 and not re.match(r"^\d{4}[-/]\d{2}[-/]\d{2}$", raw_ph):
                    add_entity("PHONE", raw_ph, page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.90, "regex")

            # 3. Monetary values
            for m in MONEY_RE.finditer(text):
                add_entity("MONEY", m.group(0), page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.96, "regex")

            # 4. Dates & Deadlines
            for m in DATE_RE.finditer(text):
                excerpt = self._get_sentence_excerpt(text, m.start(), m.end())
                excerpt_low = excerpt.lower()
                is_deadline = any(kw in excerpt_low for kw in DEADLINE_KEYWORDS)
                etype = "DEADLINE" if is_deadline else "DATE"
                add_entity(etype, m.group(0), page_num, excerpt, 0.93 if is_deadline else 0.95, "regex+context")

            # 5. Addresses
            for m in ADDRESS_RE.finditer(text):
                add_entity("ADDRESS", m.group(0), page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.85, "regex")

            # 6. Contract Durations
            for m in DURATION_RE.finditer(text):
                excerpt = self._get_sentence_excerpt(text, m.start(), m.end())
                add_entity("CONTRACT_DURATION", m.group(0), page_num, excerpt, 0.86, "regex")

            # 7. Technical Specifications
            for m in TECH_SPEC_RE.finditer(text):
                add_entity("TECHNICAL_SPEC", m.group(0), page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.88, "regex")

            # 8. Organizations (regex suffixes)
            for m in ORG_SUFFIX_RE.finditer(text):
                add_entity("ORGANIZATION", m.group(1), page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.87, "pattern")

            # 9. Obligations (sentence-level)
            sentences = re.split(r"(?<=[.!?])\s+", text)
            for sent in sentences:
                sent_clean = " ".join(sent.split()).strip()
                if 25 <= len(sent_clean) <= 320:
                    low = sent_clean.lower()
                    if any(kw in low for kw in OBLIGATION_KEYWORDS):
                        add_entity("OBLIGATION", sent_clean, page_num, sent_clean, 0.82, "linguistic_rule")

            # 10. spaCy NER (if available) for PERSON, ORG, GPE
            if nlp is not None:
                doc = nlp(text[:100000])
                for ent in doc.ents:
                    if ent.label_ in {"PERSON", "ORG"}:
                        mapped = "PERSON" if ent.label_ == "PERSON" else "ORGANIZATION"
                        excerpt = self._get_sentence_excerpt(text, ent.start_char, ent.end_char)
                        add_entity(mapped, ent.text, page_num, excerpt, 0.88, "spacy_ner")
            else:
                # Fallback PERSON heuristic: Title + Name (Dr./Mr./Ms./Prof.) or "Signed by: Name"
                person_pat = re.compile(
                    r"\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Author:|Prepared by:|Signed by:)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\b"
                )
                for m in person_pat.finditer(text):
                    add_entity("PERSON", m.group(1), page_num, self._get_sentence_excerpt(text, m.start(), m.end()), 0.80, "heuristic")

        return results


ner_extractor = NERExtractor()
