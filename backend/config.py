"""Application configuration loaded from environment variables."""
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "DocuIntel"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "docuintel-dev-secret-key-change-in-production"

    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'data' / 'docuintel.db').as_posix()}"

    UPLOAD_DIR: Path = BASE_DIR / "data" / "uploads"
    INDEX_DIR: Path = BASE_DIR / "data" / "vector_index"
    EXPORT_DIR: Path = BASE_DIR / "data" / "exports"
    MAX_FILE_SIZE_MB: int = 50
    ENABLE_AUTH: bool = False

    LLM_PROVIDER: str = "auto"  # auto | openai | gemini | groq | local | none
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_BASE_URL: str = ""
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.0-flash"
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"

    LOCAL_LLM_BASE_URL: str = "http://localhost:11434/v1"
    LOCAL_LLM_MODEL: str = "llama3.2"

    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    SUMMARIZATION_MODEL: str = "facebook/bart-large-cnn"
    USE_TRANSFORMER_MODELS: bool = True
    OCR_ENGINE: str = "auto"  # auto | rapidocr | tesseract | none
    TESSERACT_CMD: str = ""

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def max_file_size_bytes(self) -> int:
        return self.MAX_FILE_SIZE_MB * 1024 * 1024

    def ensure_directories(self) -> None:
        self.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        self.INDEX_DIR.mkdir(parents=True, exist_ok=True)
        self.EXPORT_DIR.mkdir(parents=True, exist_ok=True)
        db_parent = BASE_DIR / "data"
        db_parent.mkdir(parents=True, exist_ok=True)


settings = Settings()
settings.ensure_directories()
