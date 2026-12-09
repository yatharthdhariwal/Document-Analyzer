"""File signature validation, size limits, and safe filename handling."""
import hashlib
import re
import uuid
import zipfile
from pathlib import Path
from typing import Tuple

from backend.config import settings

ALLOWED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".txt",
    ".md",
    ".csv",
    ".xlsx",
    ".pptx",
    ".png",
    ".jpg",
    ".jpeg",
}

MIME_MAP = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


class FileValidationError(ValueError):
    """Raised when an uploaded file fails security or format validation."""


def sanitize_filename(filename: str) -> str:
    """Strip path traversal components and non-safe characters."""
    base = Path(filename).name
    base = re.sub(r"[^\w.\- ]+", "_", base).strip()
    if not base or base in {".", ".."}:
        base = "document"
    return base[:200]


def make_safe_storage_name(original_filename: str) -> str:
    """Create a collision-free, traversal-safe storage filename."""
    clean = sanitize_filename(original_filename)
    ext = Path(clean).suffix.lower()
    stem = Path(clean).stem[:80]
    return f"{uuid.uuid4().hex[:12]}_{stem}{ext}"


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _is_text_payload(data: bytes) -> bool:
    """Verify payload is text rather than a binary executable or random binary."""
    if not data:
        return False
    # Reject common executable signatures (PE/MZ, ELF, Mach-O)
    if data[:2] == b"MZ" or data[:4] == b"\x7fELF":
        return False
    sample = data[:8192]
    if b"\x00" in sample:
        return False
    try:
        sample.decode("utf-8")
        return True
    except UnicodeDecodeError:
        try:
            sample.decode("latin-1")
            # Ensure mostly printable characters
            printable = sum(1 for b in sample if 32 <= b <= 126 or b in (9, 10, 13))
            return (printable / max(len(sample), 1)) > 0.75
        except Exception:
            return False


def validate_file_bytes(filename: str, data: bytes) -> Tuple[str, str]:
    """
    Validate file extension, size, and magic bytes/signature.
    Returns (file_type, mime_type).
    """
    if not filename:
        raise FileValidationError("Filename is required.")

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise FileValidationError(
            f"Unsupported file type '{ext}'. Allowed types: {', '.join(sorted(ALLOWED_EXTENSIONS))}"
        )

    if len(data) == 0:
        raise FileValidationError("Uploaded file is empty (0 bytes).")

    if len(data) > settings.max_file_size_bytes:
        raise FileValidationError(
            f"File size ({len(data) / (1024 * 1024):.2f} MB) exceeds limit of {settings.MAX_FILE_SIZE_MB} MB."
        )

    # Signature / magic-byte verification
    if ext == ".pdf":
        if not data.lstrip()[:5].startswith(b"%PDF-"):
            raise FileValidationError("Invalid PDF signature: file does not start with %PDF-.")
    elif ext in {".docx", ".xlsx", ".pptx"}:
        if not data[:4] == b"PK\x03\x04":
            raise FileValidationError(f"Invalid {ext.upper()} signature: expected OOXML ZIP header.")
        import io
        if not zipfile.is_zipfile(io.BytesIO(data)):
            raise FileValidationError(f"Corrupted {ext.upper()} archive.")
    elif ext == ".png":
        if not data[:8] == b"\x89PNG\r\n\x1a\n":
            raise FileValidationError("Invalid PNG signature.")
    elif ext in {".jpg", ".jpeg"}:
        if not data[:3] == b"\xff\xd8\xff":
            raise FileValidationError("Invalid JPEG signature.")
    elif ext in {".txt", ".md", ".csv"}:
        if not _is_text_payload(data):
            raise FileValidationError(f"Invalid {ext.upper()} file: binary or unreadable content detected.")

    return ext.lstrip("."), MIME_MAP[ext]
