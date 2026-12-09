"""OCR engine supporting RapidOCR (ONNX) and Tesseract with real confidence reporting."""
from dataclasses import dataclass
from typing import Optional
import io
import numpy as np
from PIL import Image

from backend.config import settings
from backend.logging_config import logger


@dataclass
class OCRResult:
    text: str
    confidence: Optional[float]  # 0.0 - 1.0 mean box confidence, None if unavailable
    engine: str


class OCREngine:
    """Lazy-loaded OCR wrapper with RapidOCR primary and Tesseract fallback."""

    def __init__(self) -> None:
        self._rapidocr = None
        self._rapidocr_checked = False
        self._tesseract_available = None

    def _get_rapidocr(self):
        if not self._rapidocr_checked:
            self._rapidocr_checked = True
            try:
                from rapidocr_onnxruntime import RapidOCR
                self._rapidocr = RapidOCR()
                logger.info("Initialized RapidOCR ONNX engine.")
            except Exception as exc:
                logger.warning(f"RapidOCR unavailable: {exc}")
                self._rapidocr = None
        return self._rapidocr

    def _check_tesseract(self) -> bool:
        if self._tesseract_available is None:
            try:
                import pytesseract
                if settings.TESSERACT_CMD:
                    pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD
                pytesseract.get_tesseract_version()
                self._tesseract_available = True
                logger.info("Tesseract OCR binary detected.")
            except Exception:
                self._tesseract_available = False
        return self._tesseract_available

    def run_ocr_on_image_bytes(self, image_bytes: bytes) -> OCRResult:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        return self.run_ocr_on_pil(image)

    def run_ocr_on_pil(self, image: Image.Image) -> OCRResult:
        engine_pref = settings.OCR_ENGINE.lower()
        if engine_pref == "none":
            return OCRResult(text="", confidence=None, engine="none")

        if engine_pref in {"auto", "rapidocr"}:
            rapid = self._get_rapidocr()
            if rapid is not None:
                try:
                    img_np = np.array(image)
                    result, _ = rapid(img_np)
                    if not result:
                        return OCRResult(text="", confidence=0.0, engine="rapidocr")
                    lines = []
                    scores = []
                    for item in result:
                        # item format: [box, text, score]
                        if len(item) >= 3:
                            lines.append(str(item[1]))
                            scores.append(float(item[2]))
                    mean_conf = float(sum(scores) / len(scores)) if scores else 0.0
                    return OCRResult(
                        text="\n".join(lines).strip(),
                        confidence=round(mean_conf, 4),
                        engine="rapidocr",
                    )
                except Exception as exc:
                    logger.warning(f"RapidOCR failed on image: {exc}")

        if engine_pref in {"auto", "tesseract"} and self._check_tesseract():
            try:
                import pytesseract
                data = pytesseract.image_to_data(image, output_type=pytesseract.Output.DICT)
                words = []
                confs = []
                for txt, conf in zip(data.get("text", []), data.get("conf", [])):
                    txt_clean = str(txt).strip()
                    if txt_clean:
                        words.append(txt_clean)
                        try:
                            c = float(conf)
                            if c >= 0:
                                confs.append(c / 100.0)
                        except ValueError:
                            pass
                text = pytesseract.image_to_string(image).strip()
                mean_conf = round(sum(confs) / len(confs), 4) if confs else None
                return OCRResult(text=text, confidence=mean_conf, engine="tesseract")
            except Exception as exc:
                logger.warning(f"Tesseract OCR failed: {exc}")

        return OCRResult(text="", confidence=None, engine="unavailable")


ocr_engine = OCREngine()
