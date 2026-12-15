"""Multilingual friendly confirmation read-back generator for browser TTS."""

from __future__ import annotations

from typing import Any, Mapping

from .intake import WorkLogIntakeResult, normalize_language

_TASK_LABELS: dict[str, dict[str, str]] = {
    "cotton_bag_stitching": {
        "en": "cotton bag stitching",
        "hi": "कपड़े के थैले की सिलाई",
        "mr": "कापडी पिशवी शिवणकाम",
        "kn": "ಹತ್ತಿ ಚೀಲ ಹೊಲಿಗೆ",
    },
    "papad_rolling": {
        "en": "papad rolling",
        "hi": "पापड़ बनाना",
        "mr": "पापड लाटणे",
        "kn": "ಹಪ್ಪಳ ಲಟ್ಟಿಸುವುದು",
    },
    "pickle_packaging": {
        "en": "pickle packaging",
        "hi": "अचार पैकिंग",
        "mr": "लोणचे पॅकिंग",
        "kn": "ಉಪ್ಪಿನಕಾಯಿ ಪ್ಯಾಕಿಂಗ್",
    },
    "masala_grinding": {
        "en": "masala grinding",
        "hi": "मसाला पिसाई",
        "mr": "मसाला दळणे",
        "kn": "ಮಸಾಲೆ ಪುಡಿ ಮಾಡುವುದು",
    },
    "diya_painting": {
        "en": "diya painting",
        "hi": "दीया रंगाई",
        "mr": "पणती रंगकाम",
        "kn": "ಮಣ್ಣಿನ ದೀಪ ಬಣ್ಣ ಹಚ್ಚುವುದು",
    },
    "candle_making": {
        "en": "candle making",
        "hi": "मोमबत्ती बनाना",
        "mr": "मेणबत्ती बनवणे",
        "kn": "ಮೇಣದಬತ್ತಿ ತಯಾರಿಕೆ",
    },
    "incense_rolling": {
        "en": "incense rolling",
        "hi": "अगरबत्ती बनाना",
        "mr": "अगरबत्ती वळणे",
        "kn": "ಅಗರಬತ್ತಿ ಸುತ್ತುವುದು",
    },
    "basket_weaving": {
        "en": "basket weaving",
        "hi": "टोकरी बुनाई",
        "mr": "टोपली विणकाम",
        "kn": "ಬುಟ್ಟಿ ಹೆಣೆಯುವುದು",
    },
    "embroidery_work": {
        "en": "embroidery work",
        "hi": "कढ़ाई का काम",
        "mr": "भरतकाम",
        "kn": "ಕಸೂತಿ ಕೆಲಸ",
    },
    "soap_making": {
        "en": "soap making",
        "hi": "साबुन बनाना",
        "mr": "साबण बनवणे",
        "kn": "ಸಾಬೂನು ತಯಾರಿಕೆ",
    },
}

_UNIT_LABELS: dict[str, dict[str, str]] = {
    "bags": {"en": "bags", "hi": "थैले", "mr": "पिशव्या", "kn": "ಚೀಲಗಳು"},
    "pieces": {"en": "pieces", "hi": "नग", "mr": "नग", "kn": "ತುಂಡುಗಳು"},
    "jars": {"en": "jars", "hi": "बरनियां", "mr": "बरण्या", "kn": "ಜಾರ್‌ಗಳು"},
    "packets": {"en": "packets", "hi": "पैकेट", "mr": "पाकीटे", "kn": "ಪ್ಯಾಕೆಟ್‌ಗಳು"},
    "kg": {"en": "kg", "hi": "किलो", "mr": "किलो", "kn": "ಕೆ.ಜಿ"},
    "grams": {"en": "grams", "hi": "ग्राम", "mr": "ग्रॅम", "kn": "ಗ್ರಾಂ"},
    "boxes": {"en": "boxes", "hi": "डिब्बे", "mr": "डब्बे", "kn": "ಪೆಟ್ಟಿಗೆಗಳು"},
    "dozen": {"en": "dozen", "hi": "दर्जन", "mr": "डझन", "kn": "ಡಜನ್"},
    "units": {"en": "units", "hi": "इकाइयां", "mr": "नग", "kn": "ಘಟಕಗಳು"},
}


def _localize_task(task_name: str, language: str) -> str:
    normalized = task_name.strip().lower().replace(" ", "_")
    labels = _TASK_LABELS.get(normalized)
    if labels and language in labels:
        return labels[language]
    return normalized.replace("_", " ")


def _localize_unit(unit: str, language: str) -> str:
    normalized = (unit or "units").strip().lower()
    labels = _UNIT_LABELS.get(normalized)
    if labels and language in labels:
        return labels[language]
    return normalized


def _format_quantity(quantity: int | float) -> str:
    if isinstance(quantity, float) and quantity.is_integer():
        return str(int(quantity))
    return str(quantity)


def generate_readback_from_fields(
    *,
    task_name: str,
    quantity_done: int | float | None,
    unit: str = "units",
    language: str = "en",
    needs_clarification: bool = False,
) -> str:
    """Create a short, friendly TTS confirmation sentence in Marathi, Hindi, or English."""
    lang = normalize_language(language)
    clean_task = (task_name or "unknown").strip().lower()

    if needs_clarification or clean_task == "unknown" or quantity_done is None or quantity_done <= 0:
        if quantity_done is not None and quantity_done > 0 and clean_task == "unknown":
            qty_str = _format_quantity(quantity_done)
            unit_label = _localize_unit(unit, lang)
            if lang == "mr":
                return f"मला {qty_str} {unit_label} समजले आहेत. कृपया कोणते काम केले ते स्पष्ट सांगा."
            if lang == "hi":
                return f"मुझे {qty_str} {unit_label} समझ आया है। कृपया बताएं कि आपने कौन सा काम किया।"
            if lang == "kn":
                return f"ನನಗೆ {qty_str} {unit_label} ಎಂದು ಅರ್ಥವಾಗಿದೆ. ನೀವು ಯಾವ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ ಎಂದು ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ."
            return f"I heard {qty_str} {unit_label}. Could you please tell me which item you worked on?"

        if lang == "mr":
            return "माफ करा, कृपया कामाचे नाव आणि प्रमाण पुन्हा स्पष्ट सांगा."
        if lang == "hi":
            return "माफ़ कीजिए, कृपया काम का नाम और मात्रा दोबारा साफ़ बताएं।"
        if lang == "kn":
            return "ಕ್ಷಮಿಸಿ, ದಯವಿಟ್ಟು ಕೆಲಸದ ಹೆಸರು ಮತ್ತು ಪ್ರಮಾಣವನ್ನು ಮತ್ತೊಮ್ಮೆ ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ."
        return "Sorry, I did not catch everything clearly. Could you please repeat the item and quantity?"

    qty_str = _format_quantity(quantity_done)
    task_label = _localize_task(clean_task, lang)
    unit_label = _localize_unit(unit, lang)

    if lang == "mr":
        return f"धन्यवाद! मी {task_label} साठी {qty_str} {unit_label} नोंदवले आहेत. हे बरोबर आहे का?"
    if lang == "hi":
        return f"धन्यवाद! मैंने {task_label} के लिए {qty_str} {unit_label} दर्ज किए हैं। क्या यह सही है?"
    if lang == "kn":
        return f"ಧನ್ಯವಾದಗಳು! ನಾನು {task_label} ಗಾಗಿ {qty_str} {unit_label} ದಾಖಲಿಸಿದ್ದೇನೆ. ಇದು ಸರಿಯಾಗಿದೆಯೇ?"
    return f"Thank you! I recorded {qty_str} {unit_label} for {task_label}. Is that correct?"


def generate_readback(
    extraction: WorkLogIntakeResult | Mapping[str, Any],
    *,
    language: str | None = None,
) -> str:
    """Create a TTS-ready confirmation sentence from a WorkLogIntakeResult or dict."""
    if isinstance(extraction, Mapping):
        lang = language or str(extraction.get("language") or "en")
        return generate_readback_from_fields(
            task_name=str(extraction.get("task_name") or "unknown"),
            quantity_done=extraction.get("quantity_done"),
            unit=str(extraction.get("unit") or "units"),
            language=lang,
            needs_clarification=bool(extraction.get("needs_clarification", False)),
        )

    return generate_readback_from_fields(
        task_name=extraction.task_name,
        quantity_done=extraction.quantity_done,
        unit=extraction.unit,
        language=language or extraction.language,
        needs_clarification=extraction.needs_clarification,
    )
