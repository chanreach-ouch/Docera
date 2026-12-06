import base64
import io
import os
from pathlib import Path
import re

import pikepdf
import pymupdf
import uharfbuzz as hb

from app.core.errors import AppError
from app.services.pdf.khmer_normalizer import repair_legacy_khmer
from app.services.pdf.layout_engine import (
    LayoutResult,
    is_khmer_text,
    resolve_font_path,
    shape_text_layout,
)

SUPPORTED_SIMPLE_ENCODINGS = {"/WinAnsiEncoding", "/StandardEncoding", "/MacRomanEncoding"}
SUBSET_PREFIX_RE = re.compile(r"^/[A-Z]{6}\+")


def _codec_for_encoding(encoding_name: str | None) -> str:
    if encoding_name == "/MacRomanEncoding":
        return "mac_roman"
    return "cp1252"


def _decode_pdf_text(obj, codec: str = "cp1252") -> str | None:
    if isinstance(obj, pikepdf.String):
        try:
            raw = bytes(obj)
            # Check UTF-16BE BOM
            if raw.startswith(b"\xfe\xff"):
                return raw[2:].decode("utf-16-be", errors="strict")
            return raw.decode(codec, errors="replace")
        except Exception:
            return None
    if isinstance(obj, pikepdf.Array):
        parts: list[str] = []
        for item in obj:
            if isinstance(item, pikepdf.String):
                decoded = _decode_pdf_text(item, codec=codec)
                if decoded is None:
                    return None
                parts.append(decoded)
        return "".join(parts)
    return None


def _font_support_info(resources: pikepdf.Object | None, font_name: str | None) -> tuple[bool, str | None, str]:
    if not isinstance(resources, pikepdf.Dictionary) or not font_name:
        return False, "Missing font resource", "cp1252"
    fonts = resources.get("/Font")
    if not isinstance(fonts, pikepdf.Dictionary) or font_name not in fonts:
        return False, "Font not declared on page", "cp1252"
    font_obj = fonts[font_name]
    if not isinstance(font_obj, pikepdf.Dictionary):
        return False, "Invalid font dictionary", "cp1252"
    subtype = str(font_obj.get("/Subtype", ""))
    if subtype == "/Type0":
        return False, "CID/Type0 subset font (glyph mapping not safely editable in stream)", "cp1252"
    base_font = str(font_obj.get("/BaseFont", ""))
    descriptor = font_obj.get("/FontDescriptor")
    has_embedded_stream = isinstance(descriptor, pikepdf.Dictionary) and any(
        k in descriptor for k in ("/FontFile", "/FontFile2", "/FontFile3")
    )
    if SUBSET_PREFIX_RE.match(base_font) and has_embedded_stream:
        return False, f"Embedded subset font ({base_font.lstrip('/')}) may lack replacement glyphs", "cp1252"
    encoding = font_obj.get("/Encoding")
    if encoding is None:
        return True, None, "cp1252"
    if isinstance(encoding, pikepdf.Name) and str(encoding) in SUPPORTED_SIMPLE_ENCODINGS:
        return True, None, _codec_for_encoding(str(encoding))
    return False, f"Custom font encoding ({encoding}) is not safely editable", "cp1252"


def font_to_standard(font_name: str, flags: int = 0) -> str:
    """Normalize arbitrary PDF font names into standard PDF font names supported by Docera."""
    fn = font_name.lower().replace("+", "-")
    if "-" in fn:
        parts = fn.split("-")
        fn = parts[-1] if len(parts) > 1 else parts[0]

    # Specific Khmer OpenType fonts
    if "battambang" in fn:
        return "KhmerOSBattambang"
    if "muol" in fn or "moul" in fn:
        return "KhmerOSMuol"
    if "khmer" in fn:
        if "serif" in fn:
            return "Noto Serif Khmer"
        if "noto" in fn or "sans" in fn:
            return "Noto Sans Khmer"
        return "KhmerOS"

    is_bold = bool(flags & 16) or any(k in fn for k in ("bold", "black", "heavy", "medium", "semibold"))
    is_italic = bool(flags & 2) or any(k in fn for k in ("italic", "oblique", "slanted"))

    if any(k in fn for k in ("times", "roman", "serif", "cambria", "georgia", "garamond", "minion")):
        if is_bold and is_italic:
            return "times-bolditalic"
        if is_bold:
            return "times-bold"
        if is_italic:
            return "times-italic"
        return "times-roman"
    if any(k in fn for k in ("courier", "mono", "consolas", "menlo", "typewriter", "code")):
        if is_bold and is_italic:
            return "courier-boldoblique"
        if is_bold:
            return "courier-bold"
        if is_italic:
            return "courier-oblique"
        return "courier"
    # Default to Helvetica family
    if is_bold and is_italic:
        return "helv-boldoblique"
    if is_bold:
        return "helv-bold"
    if is_italic:
        return "helv-oblique"
    return "helv"


def int_to_hex(color_int: int) -> str:
    """Convert PyMuPDF integer color (0xRRGGBB) to hex string #RRGGBB."""
    r = (color_int >> 16) & 255
    g = (color_int >> 8) & 255
    b = color_int & 255
    return f"#{r:02x}{g:02x}{b:02x}"


def hex_to_rgb(hex_str: str) -> tuple[float, float, float]:
    """Convert #RRGGBB string to 0.0-1.0 RGB tuple for PyMuPDF."""
    h = (hex_str or "#000000").lstrip("#").strip()
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) == 6:
        try:
            return (
                int(h[0:2], 16) / 255.0,
                int(h[2:4], 16) / 255.0,
                int(h[4:6], 16) / 255.0,
            )
        except ValueError:
            pass
    return (0.0, 0.0, 0.0)


def has_khmer(text: str) -> bool:
    """Check if string contains any characters in the Khmer Unicode range (U+1780 to U+17FF)."""
    return any(0x1780 <= ord(c) <= 0x17FF for c in text)


def resolve_khmer_font(font_name: str | None = None) -> tuple[str, str]:
    """
    Resolve the best available Khmer TrueType font path and canonical family name.
    Prioritizes exact match for KhmerOSBattambang, KhmerOSMuol, KhmerOS, NotoSansKhmer, NotoSerifKhmer.
    Falls back gracefully to full OpenType Khmer fonts with complete GSUB/GPOS tables.
    """
    return resolve_font_path(font_name, is_khmer=True)


def shape_text_runs(
    text: str,
    font_path: str,
    font_size: float,
    script: str = "Khmr",
    language: str = "km",
) -> tuple[list[dict], float, float]:
    """
    Shape complex text using HarfBuzz (uharfbuzz).
    Applies OpenType GSUB (consonant clusters, subscripts, ligatures, pre-base vowels)
    and GPOS (combining marks, vertical & horizontal offsets).
    """
    with open(font_path, "rb") as f:
        font_data = f.read()

    face = hb.Face(font_data)
    font = hb.Font(face)
    upem = float(face.upem)
    scale = font_size / upem

    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    if script:
        buf.script = script
    if language:
        buf.language = language

    hb.shape(font, buf)

    glyphs = []
    total_width = 0.0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        x_adv = pos.x_advance * scale
        y_adv = pos.y_advance * scale
        x_off = pos.x_offset * scale
        y_off = pos.y_offset * scale
        glyphs.append({
            "gid": info.codepoint,
            "cluster": info.cluster,
            "x_advance": x_adv,
            "y_advance": y_adv,
            "x_offset": x_off,
            "y_offset": y_off,
        })
        total_width += x_adv

    return glyphs, total_width, upem


def extract_text_spans(pdf_bytes: bytes, page_number: int) -> dict:
    """
    Extract structured text spans from a PDF page using PyMuPDF.
    Provides precise coordinates (bbox and origin), fonts, sizes, and colors
    for interactive on-canvas selection and in-place editing.
    """
    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise AppError("invalid_pdf", "Failed to parse PDF document for text inspection.", 422) from exc

    if doc.is_encrypted:
        raise AppError("encrypted_pdf", "Unlock this password-protected PDF before running this tool.", 422)

    if page_number < 1 or page_number > len(doc):
        raise AppError("invalid_request", f"Page {page_number} is out of bounds (1-{len(doc)}).", 422)

    page = doc[page_number - 1]
    rect = page.rect
    d = page.get_text("dict")
    uri_links: list[tuple[pymupdf.Rect, str]] = []
    try:
        for lnk in page.get_links():
            if lnk.get("kind") == pymupdf.LINK_URI and lnk.get("uri") and lnk.get("from"):
                uri_links.append((pymupdf.Rect(lnk["from"]), str(lnk["uri"])))
    except Exception:
        pass
    spans: list[dict] = []

    for b_idx, block in enumerate(d.get("blocks", [])):
        if block.get("type") != 0:
            continue
        for l_idx, line in enumerate(block.get("lines", [])):
            for s_idx, span in enumerate(line.get("spans", [])):
                text = span.get("text", "")
                if not text.strip():
                    continue
                font_name = span.get("font", "Helvetica")
                flags = span.get("flags", 0)
                color_int = span.get("color", 0)
                is_khmer_span = has_khmer(text) or any(k in font_name.lower() for k in ("khmer", "battambang", "moul", "muol"))
                if is_khmer_span:
                    text = repair_legacy_khmer(text)
                std_font = font_to_standard(font_name, flags)
                if is_khmer_span and std_font.startswith("helv"):
                    std_font = "KhmerOSBattambang"

                sbbox = [round(float(c), 2) for c in span["bbox"]]
                cx = (sbbox[0] + sbbox[2]) * 0.5
                cy = (sbbox[1] + sbbox[3]) * 0.5
                matched_link = ""
                for lrect, luri in uri_links:
                    if lrect.contains(pymupdf.Point(cx, cy)):
                        matched_link = luri
                        break

                span_payload = {
                    "id": f"p{page_number}-b{b_idx}-l{l_idx}-s{s_idx}",
                    "bbox": sbbox,
                    "origin": [round(float(c), 2) for c in span["origin"]],
                    "text": text,
                    "font": font_name,
                    "standard_font": std_font,
                    "font_size": round(float(span.get("size", 12.0)), 1),
                    "color": int_to_hex(color_int),
                    "flags": flags,
                    "ascender": round(float(span.get("ascender", 0.8)), 3),
                    "descender": round(float(span.get("descender", -0.2)), 3),
                    "is_subset": "+" in font_name,
                    "page": page_number,
                }
                if matched_link:
                    span_payload["link_url"] = matched_link
                spans.append(span_payload)

    images: list[dict] = []
    seen_img_keys: set[tuple] = set()
    for idx, img in enumerate(page.get_image_info(xrefs=True)):
        xref = int(img.get("xref", 0))
        ibbox = img.get("bbox")
        if xref and ibbox and len(ibbox) == 4:
            rounded = [round(float(c), 2) for c in ibbox]
            key = (xref, rounded[0], rounded[1], rounded[2], rounded[3])
            if key in seen_img_keys:
                continue
            seen_img_keys.add(key)
            images.append({
                "id": f"p{page_number}-img-{idx}-{xref}",
                "xref": xref,
                "bbox": rounded,
                "width": int(img.get("width", 0)),
                "height": int(img.get("height", 0)),
                "page": page_number,
            })

    return {
        "page": page_number,
        "width": round(rect.width, 2),
        "height": round(rect.height, 2),
        "spans": spans,
        "total_spans": len(spans),
        "images": images,
    }


def apply_native_text_edits(pdf_bytes: bytes, edits: list[dict], *, fast_preview: bool = False) -> bytes:
    """
    Apply genuine text replacements into the PDF.
    Uses Strategy B (genuine stream redaction without white masking + high-fidelity text reconstruction)
    with HarfBuzz complex-script shaping for Khmer and accurate baseline placement.
    """
    if not edits:
        return pdf_bytes

    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise AppError("invalid_pdf", "Failed to parse PDF document for editing.", 422) from exc

    if doc.is_encrypted:
        raise AppError("encrypted_pdf", "Unlock this password-protected PDF before running this tool.", 422)

    page_edits: dict[int, list[dict]] = {}
    for e in edits:
        p = int(e.get("page", 1))
        page_edits.setdefault(p, []).append(e)

    has_complex_edits = False

    for page_num, p_edits in page_edits.items():
        if page_num < 1 or page_num > len(doc):
            continue
        page = doc[page_num - 1]

        # Step 1: Handle image edits (extract bytes first before deletion) and redact old text bboxes
        image_ops: list[tuple[dict, bytes | None]] = []
        text_edits: list[dict] = []
        for e in p_edits:
            if e.get("kind") == "image":
                xref = int(e.get("xref") or 0)
                action = str(e.get("action") or "transform")
                extracted_bytes: bytes | None = None
                if action == "transform" and xref:
                    try:
                        extracted_bytes = doc.extract_image(xref).get("image")
                    except Exception:
                        extracted_bytes = None
                elif action == "replace":
                    data_url = str(e.get("image_data_url") or "")
                    m = re.match(r"^data:image/[^;]+;base64,(.+)$", data_url, re.IGNORECASE)
                    if m:
                        extracted_bytes = base64.b64decode(m.group(1))
                image_ops.append((e, extracted_bytes))
                if xref:
                    try:
                        page.delete_image(xref)
                    except Exception:
                        pass
            else:
                text_edits.append(e)
                bbox = e.get("bbox")
                if bbox and len(bbox) == 4:
                    # Add 0.5pt padding to ensure full anti-aliased glyph removal
                    r = pymupdf.Rect(bbox[0] - 0.5, bbox[1] - 0.5, bbox[2] + 0.5, bbox[3] + 0.5)
                    page.add_redact_annot(r, fill=False)

        if text_edits:
            page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE)

        for img_e, img_bytes in image_ops:
            action = str(img_e.get("action") or "transform")
            target_bbox = img_e.get("target_bbox") or img_e.get("bbox")
            if action != "delete" and img_bytes and target_bbox and len(target_bbox) == 4:
                page.insert_image(pymupdf.Rect(*[float(c) for c in target_bbox]), stream=img_bytes)

        # Step 2: Handle font registration and text insertions
        noto_dir = Path(__file__).resolve().parent.parent.parent / "fonts" / "noto"
        inserted_font_aliases: dict[str, str] = {}

        def get_or_insert_font(font_path_str: str, alias_prefix: str) -> str:
            cached = inserted_font_aliases.get(font_path_str)
            if cached:
                return cached
            alias_name = f"{alias_prefix}_{page_num}_{len(inserted_font_aliases)}"
            page.insert_font(fontfile=font_path_str, fontname=alias_name)
            inserted_font_aliases[font_path_str] = alias_name
            return alias_name

        for idx, e in enumerate(text_edits):
            origin = e.get("target_origin") or e.get("origin")
            new_text = str(e.get("new_text", ""))
            if not origin or len(origin) != 2:
                continue
            font_size = float(e.get("font_size", 12.0))
            color_hex = str(e.get("color", "#000000"))
            rgb_color = hex_to_rgb(color_hex)
            font_name = str(e.get("font_name") or e.get("font") or "")
            flags = int(e.get("flags", 0))

            if has_khmer(new_text) or has_khmer(str(e.get("original_text", ""))):
                has_complex_edits = True
                new_text = repair_legacy_khmer(new_text)
                e["new_text"] = new_text
                font_path, font_family = resolve_khmer_font(font_name)
                alias = f"DoceraKhmer_{page_num}_{idx}"
                page.insert_font(fontfile=font_path, fontname=alias)
                # Write an off-page dummy space to ensure font descriptor and resources are committed by MuPDF
                page.insert_text((-100, -100), " ", fontname=alias, fontsize=font_size)
                e["_font_alias"] = alias
                e["_font_path"] = font_path
            else:
                # Standard Latin text insertion (prefer bundled NotoSans for modern geometric/humanist sans fonts)
                std_font = font_to_standard(font_name, flags)
                fn_low = font_name.lower()
                is_modern_sans = any(
                    k in fn_low
                    for k in (
                        "inter", "poppins", "montserrat", "century", "futura", "calibri", "segoe",
                        "lato", "opensans", "roboto", "noto", "dmsans", "dm sans", "canva",
                        "arimo", "arial", "jakarta", "aileron", "glacial", "nunito", "work",
                        "source", "grotesk",
                    )
                ) or any(ord(c) > 127 for c in new_text)
                noto_font_file: Path | None = None
                if is_modern_sans and std_font.startswith("helv"):
                    if "boldoblique" in std_font:
                        noto_font_file = noto_dir / "NotoSans-BoldItalic.ttf"
                    elif "bold" in std_font:
                        noto_font_file = noto_dir / "NotoSans-Bold.ttf"
                    elif "oblique" in std_font:
                        noto_font_file = noto_dir / "NotoSans-Italic.ttf"
                    else:
                        noto_font_file = noto_dir / "NotoSans-Regular.ttf"
                    if not noto_font_file.exists():
                        noto_font_file = None

                pymupdf_font_map = {
                    "helv": "helv",
                    "helv-bold": "hebo",
                    "helv-oblique": "heit",
                    "helv-boldoblique": "hebi",
                    "times-roman": "tiro",
                    "times-bold": "tibo",
                    "times-italic": "tiit",
                    "times-bolditalic": "tibi",
                    "courier": "cour",
                    "courier-bold": "cobo",
                    "courier-oblique": "coit",
                    "courier-boldoblique": "cobi",
                }
                mupdf_font = pymupdf_font_map.get(std_font, "helv")
                if noto_font_file is not None:
                    try:
                        mupdf_font = get_or_insert_font(str(noto_font_file), "DoceraSans")
                    except Exception:
                        pass
                lines = new_text.split("\n")
                line_height_ratio = float(e.get("line_height") or 1.25)
                line_height = font_size * max(1.0, min(2.6, line_height_ratio))
                align = str(e.get("align") or "left").lower()
                bbox_list = e.get("bbox") or [origin[0], origin[1] - font_size, origin[0] + 200, origin[1]]
                box_left = float(origin[0]) if e.get("target_origin") else (float(bbox_list[0]) if len(bbox_list) == 4 else float(origin[0]))
                box_width = float(e.get("box_width") or (float(bbox_list[2]) - float(bbox_list[0]) if len(bbox_list) == 4 else 0))
                underline = bool(e.get("underline", False))
                strikethrough = bool(e.get("strikethrough", False))
                link_url = str(e.get("link_url") or "").strip()
                runs_data = e.get("runs")

                if isinstance(runs_data, list) and len(runs_data) > 0:
                    # Render mixed-style runs line-by-line while preserving each segment's color, weight & underline
                    run_lines: list[list[dict]] = [[]]
                    for raw_run in runs_data:
                        r_txt = str(raw_run.get("text") or "")
                        if not r_txt:
                            continue
                        parts = r_txt.split("\n")
                        for p_i, p_str in enumerate(parts):
                            if p_i > 0:
                                run_lines.append([])
                            if p_str:
                                run_lines[-1].append({
                                    "text": p_str,
                                    "color": str(raw_run.get("color") or color_hex),
                                    "bold": bool(raw_run.get("bold", bool(flags & 16))),
                                    "italic": bool(raw_run.get("italic", bool(flags & 2))),
                                    "underline": bool(raw_run.get("underline", underline)),
                                    "link_url": str(raw_run.get("link_url") or link_url or "").strip(),
                                })

                    run_font_cache: dict[tuple[bool, bool], str] = {}

                    def resolve_run_font(r_bold: bool, r_italic: bool) -> str:
                        key = (r_bold, r_italic)
                        if key in run_font_cache:
                            return run_font_cache[key]
                        r_flags = (16 if r_bold else 0) | (2 if r_italic else 0)
                        r_std = font_to_standard(font_name, r_flags)
                        resolved = pymupdf_font_map.get(r_std, mupdf_font)
                        if is_modern_sans and r_std.startswith("helv"):
                            if r_bold and r_italic:
                                nfile = noto_dir / "NotoSans-BoldItalic.ttf"
                            elif r_bold:
                                nfile = noto_dir / "NotoSans-Bold.ttf"
                            elif r_italic:
                                nfile = noto_dir / "NotoSans-Italic.ttf"
                            else:
                                nfile = noto_dir / "NotoSans-Regular.ttf"
                            if nfile.exists():
                                try:
                                    resolved = get_or_insert_font(str(nfile), "DoceraSans")
                                except Exception:
                                    pass
                        run_font_cache[key] = resolved
                        return resolved

                    for l_i, line_runs in enumerate(run_lines):
                        seg_widths: list[tuple[dict, str, float]] = []
                        total_line_w = 0.0
                        for seg in line_runs:
                            seg_font = resolve_run_font(seg["bold"], seg["italic"])
                            try:
                                seg_w = pymupdf.get_text_length(seg["text"], fontname=seg_font, fontsize=font_size)
                            except Exception:
                                seg_w = len(seg["text"]) * font_size * 0.5
                            seg_widths.append((seg, seg_font, seg_w))
                            total_line_w += seg_w

                        draw_x = float(origin[0])
                        if box_width > 0:
                            if align == "center":
                                draw_x = box_left + max(0.0, (box_width - total_line_w) / 2.0)
                            elif align == "right":
                                draw_x = box_left + max(0.0, box_width - total_line_w)
                            elif align in ("left", "justify"):
                                draw_x = box_left

                        cursor_x = draw_x
                        ly = origin[1] + l_i * line_height
                        for seg, seg_font, seg_w in seg_widths:
                            seg_rgb = hex_to_rgb(seg["color"])
                            try:
                                page.insert_text((cursor_x, ly), seg["text"], fontsize=font_size, fontname=seg_font, color=seg_rgb)
                            except Exception:
                                page.insert_text((cursor_x, ly), seg["text"], fontsize=font_size, fontname="helv", color=seg_rgb)
                            if (seg["underline"] or strikethrough or seg["link_url"]) and seg["text"].strip():
                                lw = max(0.7, font_size * 0.07)
                                if seg["underline"]:
                                    uy = ly + font_size * 0.14
                                    page.draw_line((cursor_x, uy), (cursor_x + seg_w, uy), color=seg_rgb, width=lw)
                                if strikethrough:
                                    sy = ly - font_size * 0.28
                                    page.draw_line((cursor_x, sy), (cursor_x + seg_w, sy), color=seg_rgb, width=lw)
                                if seg["link_url"]:
                                    lrect = pymupdf.Rect(cursor_x, ly - font_size * 0.85, cursor_x + seg_w, ly + font_size * 0.2)
                                    page.insert_link({"kind": pymupdf.LINK_URI, "from": lrect, "uri": seg["link_url"]})
                            cursor_x += seg_w
                    continue

                for l_i, l_t in enumerate(lines):
                    is_last = l_i == len(lines) - 1
                    try:
                        text_w = pymupdf.get_text_length(l_t, fontname=mupdf_font, fontsize=font_size) if l_t else 0.0
                    except Exception:
                        text_w = len(l_t) * font_size * 0.5
                    draw_x = float(origin[0])
                    if box_width > 0:
                        if align == "center":
                            draw_x = box_left + max(0.0, (box_width - text_w) / 2.0)
                        elif align == "right":
                            draw_x = box_left + max(0.0, box_width - text_w)
                        elif align in ("left", "justify"):
                            draw_x = box_left
                    l_origin = (draw_x, origin[1] + l_i * line_height)
                    rendered_w = text_w
                    words = [w for w in l_t.split(" ") if w]
                    if align == "justify" and not is_last and len(words) > 1 and box_width > text_w:
                        try:
                            words_w = sum(pymupdf.get_text_length(w, fontname=mupdf_font, fontsize=font_size) for w in words)
                        except Exception:
                            words_w = sum(len(w) * font_size * 0.5 for w in words)
                        space_gap = (box_width - words_w) / (len(words) - 1)
                        wx = box_left
                        for w in words:
                            try:
                                page.insert_text((wx, l_origin[1]), w, fontsize=font_size, fontname=mupdf_font, color=rgb_color)
                                w_len = pymupdf.get_text_length(w, fontname=mupdf_font, fontsize=font_size)
                            except Exception:
                                page.insert_text((wx, l_origin[1]), w, fontsize=font_size, fontname="helv", color=rgb_color)
                                w_len = len(w) * font_size * 0.5
                            wx += w_len + space_gap
                        rendered_w = box_width
                    else:
                        try:
                            page.insert_text(l_origin, l_t, fontsize=font_size, fontname=mupdf_font, color=rgb_color)
                        except Exception:
                            page.insert_text(l_origin, l_t, fontsize=font_size, fontname="helv", color=rgb_color)
                    if (underline or strikethrough or link_url) and l_t.strip():
                        lw = max(0.7, font_size * 0.07)
                        if underline:
                            uy = l_origin[1] + font_size * 0.14
                            page.draw_line((draw_x, uy), (draw_x + rendered_w, uy), color=rgb_color, width=lw)
                        if strikethrough:
                            sy = l_origin[1] - font_size * 0.28
                            page.draw_line((draw_x, sy), (draw_x + rendered_w, sy), color=rgb_color, width=lw)
                        if link_url:
                            lrect = pymupdf.Rect(draw_x, l_origin[1] - font_size * 0.85, draw_x + rendered_w, l_origin[1] + font_size * 0.2)
                            page.insert_link({"kind": pymupdf.LINK_URI, "from": lrect, "uri": link_url})

    intermediate_pdf = doc.tobytes(garbage=0 if fast_preview else 3, deflate=True)

    if not has_complex_edits:
        return intermediate_pdf

    # Step 3: Inject HarfBuzz shaped glyph instructions into PDF content streams using pikepdf
    with pikepdf.open(io.BytesIO(intermediate_pdf)) as pdf:
        for page_num, p_edits in page_edits.items():
            if page_num < 1 or page_num > len(pdf.pages):
                continue
            pg = pdf.pages[page_num - 1]
            page_height = float(pg.MediaBox[3])

            stream_parts = []
            for e in p_edits:
                if e.get("kind") == "image":
                    continue
                new_text = str(e.get("new_text", ""))
                origin = e.get("target_origin") or e.get("origin")
                if not origin or len(origin) != 2 or "_font_path" not in e:
                    continue

                font_path = e["_font_path"]
                alias = e["_font_alias"]
                font_size = float(e.get("font_size", 12.0))
                color_hex = str(e.get("color", "#000000"))
                r, g, b = hex_to_rgb(color_hex)

                lines = new_text.split("\n")
                all_line_glyphs = []
                line_layouts = []
                for line_str in lines:
                    ll = shape_text_layout(
                        text=line_str,
                        font_name=e.get("font_name") or e.get("font"),
                        font_size=font_size,
                    )
                    line_layouts.append(ll)
                    all_line_glyphs.extend(ll.glyphs)

                # Inject custom ToUnicode CMap into the page's font dictionary covering all lines
                from app.services.pdf.layout_engine import build_tounicode_cmap
                cmap_str = build_tounicode_cmap(font_path, all_line_glyphs, new_text)

                font_key = f"/{alias}"
                if "/Resources" in pg and "/Font" in pg["/Resources"] and font_key in pg["/Resources"]["/Font"]:
                    font_obj = pg["/Resources"]["/Font"][font_key]
                    font_obj["/ToUnicode"] = pdf.make_stream(cmap_str.encode("latin1"))

                line_height_ratio = float(e.get("line_height") or 1.35)
                line_height = font_size * max(1.0, min(2.6, line_height_ratio))
                align = str(e.get("align") or "left").lower()
                bbox_list = e.get("bbox") or [origin[0], origin[1] - font_size, origin[0] + 200, origin[1]]
                box_left = float(origin[0]) if e.get("target_origin") else (float(bbox_list[0]) if len(bbox_list) == 4 else float(origin[0]))
                box_width = float(e.get("box_width") or (float(bbox_list[2]) - float(bbox_list[0]) if len(bbox_list) == 4 else 0))
                underline = bool(e.get("underline", False))
                strikethrough = bool(e.get("strikethrough", False))
                is_bold_khmer = bool(int(e.get("flags", 0)) & 16)
                for l_idx, ll in enumerate(line_layouts):
                    cur_x = float(origin[0])
                    if box_width > 0:
                        if align == "center":
                            cur_x = box_left + max(0.0, (box_width - ll.total_width) / 2.0)
                        elif align == "right":
                            cur_x = box_left + max(0.0, box_width - ll.total_width)
                        elif align in ("left", "justify"):
                            cur_x = box_left
                    start_x = cur_x
                    cur_y = (page_height - float(origin[1])) - (l_idx * line_height)
                    start_y = cur_y

                    stream_parts.append(f"q\n{r:.3f} {g:.3f} {b:.3f} rg\nBT\n/{alias} {font_size:.2f} Tf\n")
                    if is_bold_khmer:
                        # Subtle stroke thickening (PDF Tr=2) for Khmer bold when single weight face is loaded
                        stream_parts.append(f"{r:.3f} {g:.3f} {b:.3f} RG {max(0.25, font_size * 0.025):.2f} w 2 Tr\n")
                    for g_info in ll.glyphs:
                        gx = cur_x + g_info.x_offset
                        gy = cur_y + g_info.y_offset
                        stream_parts.append(f"1 0 0 1 {gx:.2f} {gy:.2f} Tm <{g_info.gid:04X}> Tj\n")
                        cur_x += g_info.x_advance
                        cur_y += g_info.y_advance
                    stream_parts.append("ET\n")
                    lw = max(0.7, font_size * 0.07)
                    if underline and cur_x > start_x:
                        uy = start_y - font_size * 0.14
                        stream_parts.append(f"{r:.3f} {g:.3f} {b:.3f} RG {lw:.2f} w {start_x:.2f} {uy:.2f} m {cur_x:.2f} {uy:.2f} l S\n")
                    if strikethrough and cur_x > start_x:
                        sy = start_y + font_size * 0.28
                        stream_parts.append(f"{r:.3f} {g:.3f} {b:.3f} RG {lw:.2f} w {start_x:.2f} {sy:.2f} m {cur_x:.2f} {sy:.2f} l S\n")
                    stream_parts.append("Q\n")

            if stream_parts:
                new_stream_bytes = "".join(stream_parts).encode("latin1")
                new_stream_obj = pdf.make_stream(new_stream_bytes)
                if isinstance(pg.Contents, pikepdf.Array):
                    pg.Contents.append(new_stream_obj)
                elif pg.Contents is not None:
                    pg.Contents = pikepdf.Array([pg.Contents, new_stream_obj])
                else:
                    pg.Contents = new_stream_obj

        out = io.BytesIO()
        pdf.save(out)
        return out.getvalue()


def inspect_native_content(pdf_bytes: bytes, page_number: int) -> dict:
    """
    Inspect existing PDF content stream operators on a 1-based page.
    Reports which text runs and embedded image XObjects can be safely modified or removed
    directly in the content stream without fake white-box masking.
    """
    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        if page_number < 1 or page_number > len(pdf.pages):
            raise AppError("invalid_request", f"Page {page_number} is out of bounds.", 422)
        page = pdf.pages[page_number - 1]
        resources = page.get("/Resources")
        instructions = pikepdf.parse_content_stream(page)

        current_font: str | None = None
        current_size: float = 12.0
        text_runs: list[dict] = []
        images: list[dict] = []
        form_xobject_count = 0

        for idx, (operands, operator) in enumerate(instructions):
            op = str(operator)
            if op == "Tf" and len(operands) >= 2:
                current_font = str(operands[0])
                try:
                    current_size = float(operands[1])
                except Exception:
                    current_size = 12.0
            elif op in ("Tj", "TJ") and operands:
                editable, reason, codec = _font_support_info(resources, current_font)
                decoded = _decode_pdf_text(operands[0], codec=codec)
                if decoded is None or not decoded.strip():
                    editable = False
                    reason = reason or "Non-printable or empty text operand"
                text_runs.append({
                    "op_index": idx,
                    "operator": op,
                    "text": decoded or "",
                    "font": current_font,
                    "font_size": current_size,
                    "editable": editable,
                    "reason": reason,
                })
            elif op == "Do" and operands:
                xobj_name = str(operands[0])
                xobjects = resources.get("/XObject") if isinstance(resources, pikepdf.Dictionary) else None
                if isinstance(xobjects, pikepdf.Dictionary) and xobj_name in xobjects:
                    xobj = xobjects[xobj_name]
                    if isinstance(xobj, pikepdf.Stream) and xobj.get("/Subtype") == pikepdf.Name("/Image"):
                        images.append({
                            "op_index": idx,
                            "name": xobj_name,
                            "width": int(xobj.get("/Width", 0)),
                            "height": int(xobj.get("/Height", 0)),
                            "removable": True,
                        })
                    elif isinstance(xobj, pikepdf.Stream) and xobj.get("/Subtype") == pikepdf.Name("/Form"):
                        form_xobject_count += 1

        return {
            "page": page_number,
            "text_runs": text_runs,
            "images": images,
            "form_xobject_count": form_xobject_count,
        }


def replace_native_text(pdf_bytes: bytes, page_number: int, op_index: int, new_text: str) -> bytes:
    """
    Replace a supported existing PDF text operator directly in the page's content stream.
    The previous text string is removed from the content stream (not hidden behind an overlay).
    """
    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        if page_number < 1 or page_number > len(pdf.pages):
            raise AppError("invalid_request", f"Page {page_number} is out of bounds.", 422)
        page = pdf.pages[page_number - 1]
        resources = page.get("/Resources")
        instructions = list(pikepdf.parse_content_stream(page))

        if op_index < 0 or op_index >= len(instructions):
            raise AppError("invalid_request", "Target content stream operator index is invalid.", 422)

        current_font: str | None = None
        for idx, (operands, operator) in enumerate(instructions):
            if str(operator) == "Tf" and len(operands) >= 2:
                current_font = str(operands[0])
            if idx == op_index:
                op = str(operator)
                if op not in ("Tj", "TJ"):
                    raise AppError("invalid_request", "Selected operator is not a text operator.", 422)
                editable, reason, codec = _font_support_info(resources, current_font)
                if not editable:
                    raise AppError("unsupported_native_edit", reason or "Font cannot be safely rewritten.", 422)
                try:
                    encoded = new_text.encode(codec)
                except UnicodeEncodeError as exc:
                    raise AppError(
                        "unsupported_characters",
                        f"Replacement text contains characters unsupported by this PDF font encoding ({codec}).",
                        422,
                    ) from exc
                instructions[idx] = pikepdf.ContentStreamInstruction(
                    [pikepdf.String(encoded)],
                    pikepdf.Operator("Tj"),
                )
                break

        new_stream = pikepdf.unparse_content_stream(instructions)
        page.Contents = pdf.make_stream(new_stream)
        out = io.BytesIO()
        pdf.save(out)
        return out.getvalue()


def delete_native_image(pdf_bytes: bytes, page_number: int, op_index: int) -> bytes:
    """Remove a supported embedded image XObject draw instruction ('Do') from a page content stream."""
    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        if page_number < 1 or page_number > len(pdf.pages):
            raise AppError("invalid_request", f"Page {page_number} is out of bounds.", 422)
        page = pdf.pages[page_number - 1]
        instructions = list(pikepdf.parse_content_stream(page))

        if op_index < 0 or op_index >= len(instructions):
            raise AppError("invalid_request", "Target image operator index is invalid.", 422)
        _, operator = instructions[op_index]
        if str(operator) != "Do":
            raise AppError("invalid_request", "Selected operator is not an image draw instruction.", 422)

        del instructions[op_index]
        page.Contents = pdf.make_stream(pikepdf.unparse_content_stream(instructions))
        pdf.remove_unreferenced_resources()
        out = io.BytesIO()
        pdf.save(out)
        return out.getvalue()
