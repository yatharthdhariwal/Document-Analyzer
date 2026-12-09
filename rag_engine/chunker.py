"""Structure-aware semantic text chunker with page and section tracking."""
import re
from dataclasses import dataclass
from typing import List, Optional, Tuple


@dataclass
class ChunkData:
    chunk_index: int
    page_number: int
    section_title: Optional[str]
    content: str
    token_count: int
    char_start: int
    char_end: int


HEADING_LINE_RE = re.compile(
    r"^(?:#{1,4}\s+.+|\d+(?:\.\d+)*\.?\s+[A-Z][^\n]{2,70}|[A-Z][A-Z0-9\s\-:&]{3,60}|(?:Section|Article|Chapter)\s+\w+.*)$"
)


def chunk_pages(
    pages: List[Tuple[int, str]],
    target_words: int = 200,
    overlap_words: int = 40,
) -> List[ChunkData]:
    """
    Split page-wise text into overlapping semantic chunks while preserving
    page numbers and nearest section headings.
    """
    chunks: List[ChunkData] = []
    chunk_idx = 0
    current_section: Optional[str] = None

    for page_num, text in pages:
        if not text or not text.strip():
            continue

        paragraphs = [p.strip() for p in re.split(r"\n{2,}", text) if p.strip()]
        buffer_words: List[str] = []
        buffer_start = 0
        running_char = 0

        for para in paragraphs:
            first_line = para.splitlines()[0].strip()
            if len(first_line) <= 90 and HEADING_LINE_RE.match(first_line) and not first_line.endswith("."):
                current_section = first_line.lstrip("# ").strip()

            para_words = para.split()
            if not para_words:
                continue

            # If adding this paragraph exceeds target_words and buffer is non-empty, flush buffer
            if buffer_words and len(buffer_words) + len(para_words) > target_words:
                chunk_text = " ".join(buffer_words).strip()
                chunks.append(
                    ChunkData(
                        chunk_index=chunk_idx,
                        page_number=page_num,
                        section_title=current_section,
                        content=chunk_text,
                        token_count=len(buffer_words),
                        char_start=buffer_start,
                        char_end=buffer_start + len(chunk_text),
                    )
                )
                chunk_idx += 1
                # Keep overlap
                overlap = buffer_words[-overlap_words:] if overlap_words > 0 else []
                buffer_words = overlap + para_words
                buffer_start = max(0, running_char - len(" ".join(overlap)))
            else:
                if not buffer_words:
                    buffer_start = running_char
                buffer_words.extend(para_words)

            # Handle very long single paragraphs by splitting on target_words
            while len(buffer_words) >= int(target_words * 1.4):
                slice_words = buffer_words[:target_words]
                chunk_text = " ".join(slice_words).strip()
                chunks.append(
                    ChunkData(
                        chunk_index=chunk_idx,
                        page_number=page_num,
                        section_title=current_section,
                        content=chunk_text,
                        token_count=len(slice_words),
                        char_start=buffer_start,
                        char_end=buffer_start + len(chunk_text),
                    )
                )
                chunk_idx += 1
                step = max(1, target_words - overlap_words)
                buffer_words = buffer_words[step:]
                buffer_start += len(" ".join(slice_words[:step])) + 1

            running_char += len(para) + 2

        if buffer_words:
            chunk_text = " ".join(buffer_words).strip()
            chunks.append(
                ChunkData(
                    chunk_index=chunk_idx,
                    page_number=page_num,
                    section_title=current_section,
                    content=chunk_text,
                    token_count=len(buffer_words),
                    char_start=buffer_start,
                    char_end=buffer_start + len(chunk_text),
                )
            )
            chunk_idx += 1

    return chunks
