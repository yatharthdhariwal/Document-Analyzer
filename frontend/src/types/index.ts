export type PageId =
  | "assistant"
  | "dashboard"
  | "library"
  | "upload"
  | "workspace"
  | "chat"
  | "compare"
  | "entities"
  | "analytics"
  | "reports"
  | "settings";

export interface DocKeyword {
  term: string;
  score: number;
}

export interface DocTopic {
  topic: string;
  terms: string[];
  weight: number;
}

export interface DocSection {
  title: string;
  page_number: number;
}

export interface DocClause {
  clause_type: string;
  importance: string;
  page_number: number;
  excerpt: string;
}

export interface DocRisk {
  risk_type: string;
  severity: string;
  page_number: number;
  excerpt: string;
}

export interface DocumentItem {
  id: number;
  filename: string;
  file_type: string;
  mime_type: string;
  file_size: number;
  status: "pending" | "processing" | "completed" | "failed";
  progress: number;
  status_message: string;
  error_message?: string | null;
  category: string;
  category_confidence: number;
  page_count: number;
  word_count: number;
  char_count: number;
  processing_time_ms: number;
  ocr_used: boolean;
  ocr_confidence?: number | null;
  summary?: string | null;
  summary_method?: string | null;
  key_findings: string[];
  keywords: DocKeyword[];
  topics: DocTopic[];
  structure: DocSection[];
  clauses: DocClause[];
  risks: DocRisk[];
  metadata: Record<string, unknown>;
  created_at?: string | null;
}

export interface DocumentPage {
  page_number: number;
  text: string;
  ocr_used: boolean;
  ocr_confidence?: number | null;
  tables: string[][][];
  char_count: number;
}

export interface EntityItem {
  id: number;
  document_id: number;
  filename: string;
  entity_type: string;
  value: string;
  page_number: number;
  source_excerpt?: string;
  confidence: number;
  extraction_method: string;
}

export interface Citation {
  citation_id: number;
  document_id: number;
  filename: string;
  page_number: number;
  section_title?: string | null;
  excerpt: string;
  relevance_score: number;
  dense_score: number;
  bm25_score: number;
}

export interface ChatMessageItem {
  id?: number;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  confidence_info?: {
    top_retrieval_score?: number;
    mean_top_k_score?: number;
    metric?: string;
    explanation?: string;
  };
  model_used?: string;
  grounded?: boolean;
}

export interface AnalyticsData {
  total_documents: number;
  completed_documents: number;
  failed_documents: number;
  total_pages: number;
  total_words: number;
  total_entities: number;
  avg_processing_time_ms: number;
  avg_classification_confidence: number;
  avg_ocr_confidence: number | null;
  categories: { name: string; count: number }[];
  file_types: { name: string; count: number }[];
  top_keywords: { term: string; count: number }[];
  topic_distribution: { topic: string; count: number }[];
  entity_distribution: { type: string; count: number }[];
  document_stats: {
    id: number;
    filename: string;
    category: string;
    pages: number;
    words: number;
    processing_time_ms: number;
    ocr_used: boolean;
  }[];
}

export interface ComparisonResult {
  comparison_id?: number;
  doc_a: { id: number; filename: string };
  doc_b: { id: number; filename: string };
  semantic_similarity: number;
  lexical_similarity: number;
  legal_disclaimer: string;
  sections: {
    common: string[];
    missing_in_doc_b: string[];
    added_in_doc_b: string[];
  };
  dates_and_deadlines: {
    only_in_doc_a: string[];
    only_in_doc_b: string[];
    shared: string[];
  };
  financial_values: {
    only_in_doc_a: string[];
    only_in_doc_b: string[];
    shared: string[];
  };
  clauses: {
    only_in_doc_a: string[];
    only_in_doc_b: string[];
    shared: string[];
  };
  terminology_changes: {
    unique_to_doc_a: string[];
    unique_to_doc_b: string[];
  };
  potential_contradictions: {
    doc_a_statement: string;
    doc_b_statement: string;
    reason: string;
  }[];
  content_diff: {
    removed_or_changed_from_doc_a: string[];
    added_or_changed_in_doc_b: string[];
  };
}

export interface GeneratedReportItem {
  id: number;
  document_id: number;
  title: string;
  format: "pdf" | "docx";
  created_at: string;
  download_url: string;
}
