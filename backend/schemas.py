"""Pydantic request and response schemas for DocuIntel API."""
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class UserRegister(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    username: str = Field(..., min_length=2, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)


class UserLogin(BaseModel):
    username: str
    password: str


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    document_ids: Optional[List[int]] = None
    session_id: Optional[int] = None
    top_k: int = Field(default=5, ge=1, le=15)


class CompareRequest(BaseModel):
    doc_a_id: int
    doc_b_id: int


class ReportGenerateRequest(BaseModel):
    document_id: int
    format: str = Field(default="pdf", pattern="^(pdf|docx)$")
    title: Optional[str] = None


class SettingsUpdate(BaseModel):
    llm_provider: Optional[str] = Field(default=None, pattern="^(openai|local|none)$")
    openai_model: Optional[str] = None
    local_llm_model: Optional[str] = None
    ocr_engine: Optional[str] = Field(default=None, pattern="^(auto|rapidocr|tesseract|none)$")


class AppendTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=200000)
    as_new_page: bool = False


class AIActionRequest(BaseModel):
    action: str = Field(
        ...,
        pattern="^(summarize|compare|key_points|exec_brief|conflicts|explain|ask)$",
    )
    document_ids: List[int] = Field(default_factory=list)
    selected_text: Optional[str] = Field(default=None, max_length=50000)
    question: Optional[str] = Field(default=None, max_length=2000)
    session_id: Optional[int] = None

