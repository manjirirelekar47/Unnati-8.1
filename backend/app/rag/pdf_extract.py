"""Zero-dependency PDF text extraction for SHG policy/spec uploads."""

from __future__ import annotations

import re
import zlib

_STREAM_RE = re.compile(rb"stream\r?\n(.*?)\r?\n?endstream", re.DOTALL)
_TEXT_BLOCK_RE = re.compile(rb"BT(.*?)ET", re.DOTALL)
_PAREN_STRING_RE = re.compile(rb"\(((?:\\.|[^\\()])*)\)")
_HEX_STRING_RE = re.compile(rb"<([0-9A-Fa-f\s]+)>")


def _unescape_pdf_literal(raw: bytes) -> str:
    """Decode PDF literal string escape sequences and UTF-16BE BOM when present."""
    out = bytearray()
    i = 0
    length = len(raw)
    while i < length:
        ch = raw[i]
        if ch == 92 and i + 1 < length:  # '\\'
            nxt = raw[i + 1]
            if nxt in (ord("n"), ord("r"), ord("t"), ord("b"), ord("f")):
                escape_map = {
                    ord("n"): 10,
                    ord("r"): 13,
                    ord("t"): 9,
                    ord("b"): 8,
                    ord("f"): 12,
                }
                out.append(escape_map[nxt])
                i += 2
                continue
            if nxt in (40, 41, 92):  # '(', ')', '\\'
                out.append(nxt)
                i += 2
                continue
            if 48 <= nxt <= 55:  # octal \ddd
                oct_digits = bytes(raw[i + 1 : min(i + 4, length)])
                m = re.match(rb"^[0-7]{1,3}", oct_digits)
                if m:
                    out.append(int(m.group(0), 8) & 0xFF)
                    i += 1 + len(m.group(0))
                    continue
        out.append(ch)
        i += 1

    raw_bytes = bytes(out)
    if raw_bytes.startswith((b"\xfe\xff", b"\xff\xfe")):
        try:
            return raw_bytes.decode("utf-16", errors="ignore")
        except Exception:
            pass
    try:
        return raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        return raw_bytes.decode("latin-1", errors="ignore")


def _decode_pdf_hex(raw_hex: bytes) -> str:
    cleaned = re.sub(rb"\s+", b"", raw_hex)
    if len(cleaned) % 2 == 1:
        cleaned += b"0"
    try:
        data = bytes.fromhex(cleaned.decode("ascii"))
    except Exception:
        return ""
    if data.startswith((b"\xfe\xff", b"\xff\xfe")):
        return data.decode("utf-16", errors="ignore")
    # Heuristic: 2-byte UTF-16BE when even length & contains zero high bytes or Devanagari range
    if len(data) >= 4 and len(data) % 2 == 0 and (data[0] == 0x09 or 0x00 in data[::2]):
        decoded = data.decode("utf-16-be", errors="ignore")
        if decoded.strip():
            return decoded
    return data.decode("latin-1", errors="ignore")


def _extract_strings_from_content_stream(stream_bytes: bytes) -> list[str]:
    pieces: list[str] = []
    # Extract text inside BT ... ET blocks, falling back to literal operators anywhere in stream.
    blocks = _TEXT_BLOCK_RE.findall(stream_bytes) or [stream_bytes]
    for block in blocks:
        tokens: list[tuple[int, str]] = []
        for match in _PAREN_STRING_RE.finditer(block):
            txt = _unescape_pdf_literal(match.group(1)).strip()
            if txt:
                tokens.append((match.start(), txt))
        for match in _HEX_STRING_RE.finditer(block):
            txt = _decode_pdf_hex(match.group(1)).strip()
            if txt and any(c.isalnum() for c in txt):
                tokens.append((match.start(), txt))
        tokens.sort(key=lambda item: item[0])
        if tokens:
            pieces.append(" ".join(t for _, t in tokens))
    return pieces


def extract_pdf_text(file_bytes: bytes, *, filename: str = "document.pdf") -> str:
    """Extract readable plain text from PDF bytes (uncompressed or FlateDecode) or UTF-8 text."""
    if not file_bytes:
        raise ValueError("Uploaded document is empty.")

    lowered_name = filename.lower()
    if lowered_name.endswith((".txt", ".md")) and not file_bytes.lstrip().startswith(b"%PDF-"):
        text = file_bytes.decode("utf-8", errors="replace").strip()
        if len(text) < 10:
            raise ValueError("Uploaded text document contains too little readable content.")
        return text

    if not file_bytes.lstrip().startswith(b"%PDF-"):
        raise ValueError("Unsupported file format. Please upload a valid PDF, TXT, or MD file.")

    extracted_segments: list[str] = []
    for match in _STREAM_RE.finditer(file_bytes):
        raw_stream = match.group(1)
        decompressed: bytes | None = None
        for wbits in (15, -15, 31):
            try:
                decompressed = zlib.decompress(raw_stream, wbits=wbits)
                break
            except zlib.error:
                continue
        candidate_stream = decompressed if decompressed is not None else raw_stream
        extracted_segments.extend(_extract_strings_from_content_stream(candidate_stream))

    # Handle PDFs where BT..ET operators sit directly without stream wrappers
    if not extracted_segments:
        extracted_segments.extend(_extract_strings_from_content_stream(file_bytes))

    cleaned = re.sub(r"\s+", " ", "\n".join(extracted_segments)).strip()
    if len(cleaned) < 10:
        raise ValueError(
            "Could not extract readable text from this PDF. "
            "Please upload a text-selectable PDF or Markdown/Text document."
        )
    return cleaned
