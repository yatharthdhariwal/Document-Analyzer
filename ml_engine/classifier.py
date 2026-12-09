"""TF-IDF + Calibrated Linear Classifier for automatic document categorization."""
from dataclasses import dataclass
from typing import Dict, List, Tuple
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

# Curated multi-domain training prototypes for real TF-IDF + LogisticRegression classification
TRAINING_SAMPLES: List[Tuple[str, str]] = [
    # Academic Research Paper
    (
        "Abstract Introduction Related Work Methodology Experiments Results Conclusion References "
        "et al. neural network transformer architecture dataset benchmark accuracy F1 score ablation study "
        "we propose a novel framework evaluated on standard benchmarks arXiv DOI citations",
        "Academic Research Paper",
    ),
    (
        "Peer-reviewed manuscript hypothesis empirical evaluation statistical significance p-value "
        "literature review methodology section figures tables bibliography acknowledgments",
        "Academic Research Paper",
    ),
    # Legal Agreement / Contract
    (
        "This Master Services Agreement is entered into by and between Client and Provider "
        "WHEREAS the parties desire to establish terms and conditions indemnification limitation of liability "
        "confidentiality governing law jurisdiction termination clause force majeure witnesseth",
        "Legal Agreement / Contract",
    ),
    (
        "Non-Disclosure Agreement NDA Confidential Information Receiving Party Disclosing Party "
        "shall not disclose covenants remedies injunctive relief binding arbitration severability",
        "Legal Agreement / Contract",
    ),
    # Financial Statement
    (
        "Consolidated Balance Sheet Income Statement Cash Flow Statement Assets Liabilities Shareholders Equity "
        "Revenue EBITDA Net Income Operating Expenses Gross Margin Fiscal Year Q4 Audited Financial Statements",
        "Financial Statement",
    ),
    (
        "Quarterly earnings report diluted EPS operating cash flow capital expenditures retained earnings "
        "accounts receivable long-term debt depreciation amortization",
        "Financial Statement",
    ),
    # Invoice / Receipt
    (
        "INVOICE Invoice Number INV-2025 Bill To Ship To Due Date Payment Terms Net 30 "
        "Subtotal Tax VAT Total Amount Due Qty Unit Price Line Item Remit Payment",
        "Invoice / Receipt",
    ),
    (
        "Receipt Tax Invoice Purchase Order PO Number Balance Due Wire Transfer Bank Details "
        "Item Description Quantity Rate Amount",
        "Invoice / Receipt",
    ),
    # Business Report
    (
        "Executive Summary Market Analysis Competitive Landscape Strategic Recommendations KPIs "
        "Quarterly Business Review Revenue Growth Customer Acquisition Retention ROI Stakeholders",
        "Business Report",
    ),
    (
        "Annual Operational Report key milestones business unit performance market share expansion "
        "risk mitigation strategic roadmap",
        "Business Report",
    ),
    # Technical Documentation
    (
        "API Reference Architecture Overview Installation Guide Configuration Environment Variables "
        "REST endpoints HTTP GET POST JSON payload authentication token SDK CLI Docker deployment",
        "Technical Documentation",
    ),
    (
        "System Specification Microservices Database Schema Latency Throughput SLA Requirements "
        "Troubleshooting Error Codes Kubernetes YAML",
        "Technical Documentation",
    ),
    # Resume / CV
    (
        "Curriculum Vitae Resume Work Experience Education Skills Projects Certifications "
        "Bachelor of Technology B.Tech Software Engineer Machine Learning Python React GitHub LinkedIn",
        "Resume / CV",
    ),
    (
        "Professional Summary Technical Skills Core Competencies Employment History GPA Internships "
        "Publications Awards",
        "Resume / CV",
    ),
    # General Report
    (
        "Overview Findings Observations Recommendations Appendix Summary Background Scope Objectives "
        "Assessment Inspection Conclusion",
        "General Report",
    ),
    # Spreadsheet / Tabular Data
    (
        "Sheet1 Row Column CSV Table Dataset Records ID Name Date Amount Status Category Total",
        "Spreadsheet / Tabular Data",
    ),
]


@dataclass
class ClassificationResult:
    category: str
    confidence: float
    scores: Dict[str, float]


class DocumentClassifier:
    """TF-IDF + LogisticRegression document classifier with file-type priors."""

    def __init__(self) -> None:
        texts = [t for t, _ in TRAINING_SAMPLES]
        labels = [l for _, l in TRAINING_SAMPLES]
        self.pipeline = Pipeline(
            [
                (
                    "tfidf",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        stop_words="english",
                        sublinear_tf=True,
                        max_features=5000,
                    ),
                ),
                ("clf", LogisticRegression(C=2.0, max_iter=500, random_state=42)),
            ]
        )
        self.pipeline.fit(texts, labels)
        self.classes_: List[str] = list(self.pipeline.classes_)

    def classify(self, text: str, file_type: str = "") -> ClassificationResult:
        if not text or not text.strip():
            return ClassificationResult(
                category="Unclassified",
                confidence=0.0,
                scores={},
            )

        sample = text[:12000]
        probs = self.pipeline.predict_proba([sample])[0]
        score_map = {cls: float(prob) for cls, prob in zip(self.classes_, probs)}

        # Apply modest, transparent structural priors for tabular files
        if file_type.lower() in {"csv", "xlsx"} and "Spreadsheet / Tabular Data" in score_map:
            score_map["Spreadsheet / Tabular Data"] = min(1.0, score_map["Spreadsheet / Tabular Data"] + 0.25)
            total = sum(score_map.values())
            score_map = {k: v / total for k, v in score_map.items()}

        best_cat = max(score_map, key=score_map.get)
        best_conf = round(float(score_map[best_cat]), 4)
        sorted_scores = {
            k: round(v, 4)
            for k, v in sorted(score_map.items(), key=lambda x: x[1], reverse=True)
        }
        return ClassificationResult(
            category=best_cat,
            confidence=best_conf,
            scores=sorted_scores,
        )


document_classifier = DocumentClassifier()
