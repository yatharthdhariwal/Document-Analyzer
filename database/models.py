"""SQLAlchemy ORM models for DocuIntel."""
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    JSON,
)
from sqlalchemy.orm import DeclarativeBase, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    documents = relationship("Document", back_populates="owner", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    filename = Column(String(512), nullable=False)
    safe_filename = Column(String(512), nullable=False)
    file_path = Column(String(1024), nullable=False)
    file_type = Column(String(32), nullable=False)
    mime_type = Column(String(128), nullable=True)
    file_size = Column(Integer, default=0)
    file_hash = Column(String(64), index=True, nullable=True)

    status = Column(String(32), default="pending", index=True)  # pending|processing|completed|failed
    progress = Column(Integer, default=0)  # 0..100
    status_message = Column(String(512), default="Queued for processing")
    error_message = Column(Text, nullable=True)

    category = Column(String(64), default="Unclassified", index=True)
    category_confidence = Column(Float, default=0.0)
    page_count = Column(Integer, default=0)
    word_count = Column(Integer, default=0)
    char_count = Column(Integer, default=0)
    processing_time_ms = Column(Float, default=0.0)

    ocr_used = Column(Boolean, default=False)
    ocr_confidence = Column(Float, nullable=True)

    summary = Column(Text, nullable=True)
    summary_method = Column(String(64), nullable=True)
    key_findings = Column(JSON, default=list)
    topics = Column(JSON, default=list)
    keywords = Column(JSON, default=list)
    structure = Column(JSON, default=list)
    clauses = Column(JSON, default=list)
    risks = Column(JSON, default=list)
    doc_metadata = Column(JSON, default=dict)

    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    owner = relationship("User", back_populates="documents")
    pages = relationship("DocumentPage", back_populates="document", cascade="all, delete-orphan", order_by="DocumentPage.page_number")
    entities = relationship("ExtractedEntity", back_populates="document", cascade="all, delete-orphan")
    chunks = relationship("DocumentChunk", back_populates="document", cascade="all, delete-orphan", order_by="DocumentChunk.chunk_index")


class DocumentPage(Base):
    __tablename__ = "document_pages"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    page_number = Column(Integer, nullable=False)
    text_content = Column(Text, default="")
    ocr_used = Column(Boolean, default=False)
    ocr_confidence = Column(Float, nullable=True)
    tables = Column(JSON, default=list)
    char_count = Column(Integer, default=0)

    document = relationship("Document", back_populates="pages")


class ExtractedEntity(Base):
    __tablename__ = "extracted_entities"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    entity_type = Column(String(64), nullable=False, index=True)
    value = Column(Text, nullable=False)
    normalized_value = Column(Text, nullable=True)
    page_number = Column(Integer, default=1)
    source_excerpt = Column(Text, nullable=True)
    confidence = Column(Float, default=0.0)
    extraction_method = Column(String(64), default="regex+nlp")

    document = relationship("Document", back_populates="entities")


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    chunk_index = Column(Integer, nullable=False)
    page_number = Column(Integer, default=1)
    section_title = Column(String(256), nullable=True)
    content = Column(Text, nullable=False)
    token_count = Column(Integer, default=0)
    char_start = Column(Integer, default=0)
    char_end = Column(Integer, default=0)

    document = relationship("Document", back_populates="chunks")


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    title = Column(String(256), default="New Document Chat")
    document_ids = Column(JSON, default=list)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    messages = relationship("ChatMessage", back_populates="session", cascade="all, delete-orphan", order_by="ChatMessage.created_at")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("chat_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(32), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    citations = Column(JSON, default=list)
    confidence_info = Column(JSON, default=dict)
    model_used = Column(String(128), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    session = relationship("ChatSession", back_populates="messages")


class ComparisonReport(Base):
    __tablename__ = "comparison_reports"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    doc_a_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    doc_b_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    semantic_similarity = Column(Float, default=0.0)
    lexical_similarity = Column(Float, default=0.0)
    report_data = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class GeneratedReport(Base):
    __tablename__ = "generated_reports"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(256), nullable=False)
    format = Column(String(16), nullable=False)  # pdf | docx
    file_path = Column(String(1024), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
