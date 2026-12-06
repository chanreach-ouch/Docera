from __future__ import annotations

import base64
import difflib
import io
from datetime import datetime, timezone
from typing import Literal

import pikepdf
import pymupdf
import pypdf
from PIL import Image, ImageChops, ImageCms

from app.core.errors import AppError


def _clean_pdf_header(raw_bytes: bytes) -> tuple[bytes, int]:
    """Locate %PDF- header within leading transport noise and strip garbage prefix."""
    if not raw_bytes:
        raise AppError("empty_file", "The selected file is empty.", 422)
    idx = raw_bytes.find(b"%PDF-", 0, min(len(raw_bytes), 8192))
    if idx < 0:
        raise AppError("invalid_pdf", "Could not find a valid %PDF- signature in this file.", 422)
    return raw_bytes[idx:], idx


def repair_pdf(raw_bytes: bytes, *, aggressive_rebuild: bool = False) -> dict:
    """
    Attempt multi-stage structural recovery on a damaged or malformed PDF:
    1. Strip leading transport junk before %PDF- if present.
    2. Rebuild xref tables, trailer links, and broken streams via PyMuPDF / pikepdf.
    3. Optionally raster-rebuild unreadable pages if stream recovery fails.
    """
    cleaned, header_offset = _clean_pdf_header(raw_bytes)
    warnings: list[str] = []
    if header_offset > 0:
        warnings.append(f"Stripped {header_offset} leading non-PDF bytes before %PDF- header.")

    repaired_bytes: bytes | None = None
    used_fallback_raster = False
    rebuilt_xref = False

    # Stage 1: PyMuPDF tolerant open + clean rebuild
    try:
        doc = pymupdf.open(stream=cleaned, filetype="pdf")
        if doc.is_encrypted:
            raise AppError("encrypted_pdf", "Unlock this password-protected PDF before repairing.", 422)
        if len(doc) == 0:
            raise ValueError("PDF contains zero pages")
        try:
            repaired_bytes = doc.tobytes(garbage=3, clean=True, deflate=True)
            rebuilt_xref = True
        except Exception:
            if not aggressive_rebuild:
                raise
            # Stage 1b: Aggressive page-by-page raster recovery
            rescued = pymupdf.open()
            for page in doc:
                pix = page.get_pixmap(dpi=150)
                new_page = rescued.new_page(width=page.rect.width, height=page.rect.height)
                new_page.insert_image(new_page.rect, stream=pix.tobytes("png"))
            repaired_bytes = rescued.tobytes(garbage=3, deflate=True)
            used_fallback_raster = True
            rebuilt_xref = True
            warnings.append("Rebuilt damaged page streams via 150 DPI fallback rendering.")
    except AppError:
        raise
    except Exception as mupdf_exc:
        warnings.append(f"PyMuPDF primary recovery encountered an error: {mupdf_exc}")

    # Stage 2: pikepdf recovery fallback if PyMuPDF failed
    if repaired_bytes is None:
        try:
            with pikepdf.open(io.BytesIO(cleaned), suppress_warnings=True) as pdf:
                if len(pdf.pages) == 0:
                    raise AppError("repair_failed", "The PDF has zero recoverable pages.", 422)
                buf = io.BytesIO()
                pdf.save(buf, object_stream_mode=pikepdf.ObjectStreamMode.generate)
                repaired_bytes = buf.getvalue()
                rebuilt_xref = True
                warnings.append("Recovered PDF structure using pikepdf cross-reference reconstruction.")
        except AppError:
            raise
        except Exception as exc:
            raise AppError(
                "repair_failed",
                "This PDF is too severely damaged to recover automatically.",
                422,
            ) from exc

    # Verify repaired output independently
    try:
        verify_doc = pymupdf.open(stream=repaired_bytes, filetype="pdf")
        recovered_pages = len(verify_doc)
        verify_reader = pypdf.PdfReader(io.BytesIO(repaired_bytes), strict=False)
        verification_passed = recovered_pages > 0 and len(verify_reader.pages) == recovered_pages
    except Exception as exc:
        raise AppError("repair_failed", "Repaired PDF failed structural verification.", 422) from exc

    return {
        "bytes": repaired_bytes,
        "original_bytes": len(raw_bytes),
        "repaired_bytes": len(repaired_bytes),
        "recovered_pages": recovered_pages,
        "header_offset_stripped": header_offset,
        "rebuilt_xref": rebuilt_xref,
        "used_fallback_raster": used_fallback_raster,
        "verification_passed": verification_passed,
        "warnings": warnings,
    }


def _pixmap_to_rgb_image(pix: pymupdf.Pixmap) -> Image.Image:
    if pix.alpha:
        return Image.frombytes("RGBA", (pix.width, pix.height), pix.samples).convert("RGB")
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def _pil_to_data_url(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def compare_pdfs(
    pdf_a_bytes: bytes,
    pdf_b_bytes: bytes,
    *,
    name_a: str = "original.pdf",
    name_b: str = "revised.pdf",
    max_pages: int = 25,
) -> dict:
    """
    Compare two PDFs page-by-page using line-level text diffs and visual pixel diff overlays.
    """
    try:
        doc_a = pymupdf.open(stream=pdf_a_bytes, filetype="pdf")
        doc_b = pymupdf.open(stream=pdf_b_bytes, filetype="pdf")
    except Exception as exc:
        raise AppError("invalid_pdf", "Could not parse one or both PDF documents for comparison.", 422) from exc

    if doc_a.is_encrypted or doc_b.is_encrypted:
        raise AppError("encrypted_pdf", "Unlock password-protected PDFs before comparing.", 422)

    count_a = len(doc_a)
    count_b = len(doc_b)
    compared_pages = min(max(count_a, count_b), max_pages)

    pages_out: list[dict] = []
    total_added = 0
    total_removed = 0
    changed_pages: list[int] = []

    for idx in range(compared_pages):
        page_num = idx + 1
        lines_a = doc_a[idx].get_text("text").splitlines() if idx < count_a else []
        lines_b = doc_b[idx].get_text("text").splitlines() if idx < count_b else []

        matcher = difflib.SequenceMatcher(a=lines_a, b=lines_b)
        diff_lines: list[dict] = []
        page_added = 0
        page_removed = 0
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "equal":
                for line in lines_a[i1:i2]:
                    if line.strip():
                        diff_lines.append({"type": "equal", "text": line})
            elif tag in ("replace", "delete"):
                for line in lines_a[i1:i2]:
                    if line.strip():
                        diff_lines.append({"type": "removed", "text": line})
                        page_removed += 1
            if tag in ("replace", "insert"):
                for line in lines_b[j1:j2]:
                    if line.strip():
                        diff_lines.append({"type": "added", "text": line})
                        page_added += 1

        total_added += page_added
        total_removed += page_removed

        # Visual pixel comparison at compact 96 DPI (fits cleanly in 512 MB RAM)
        img_a = _pixmap_to_rgb_image(doc_a[idx].get_pixmap(dpi=96)) if idx < count_a else None
        img_b = _pixmap_to_rgb_image(doc_b[idx].get_pixmap(dpi=96)) if idx < count_b else None

        diff_percent = 0.0
        diff_url: str | None = None
        if img_a is not None and img_b is not None:
            w = max(img_a.width, img_b.width)
            h = max(img_a.height, img_b.height)
            canvas_a = Image.new("RGB", (w, h), (255, 255, 255))
            canvas_b = Image.new("RGB", (w, h), (255, 255, 255))
            canvas_a.paste(img_a, (0, 0))
            canvas_b.paste(img_b, (0, 0))

            diff_rgb = ImageChops.difference(canvas_a, canvas_b)
            # Highlight pixels where channel delta exceeds anti-aliasing tolerance (> 18)
            gray_diff = diff_rgb.convert("L")
            mask = gray_diff.point(lambda v: 255 if v > 18 else 0)
            changed_pixels = mask.histogram()[255]
            total_pixels = max(1, w * h)
            diff_percent = round((changed_pixels / total_pixels) * 100.0, 2)

            # Build readable visual diff: muted document B with crimson highlight on changed regions
            soft_base = Image.blend(Image.new("RGB", (w, h), (255, 255, 255)), canvas_b, 0.45)
            highlight = Image.new("RGB", (w, h), (220, 38, 38))
            visual_diff = Image.composite(highlight, soft_base, mask)
            diff_url = _pil_to_data_url(visual_diff)
        else:
            diff_percent = 100.0
            only_img = img_b if img_b is not None else img_a
            diff_url = _pil_to_data_url(only_img) if only_img is not None else None

        has_changes = page_added > 0 or page_removed > 0 or diff_percent > 0.05 or idx >= count_a or idx >= count_b
        if has_changes:
            changed_pages.append(page_num)

        pages_out.append({
            "page": page_num,
            "has_changes": has_changes,
            "added_lines": page_added,
            "removed_lines": page_removed,
            "visual_diff_percent": diff_percent,
            "diff_lines": diff_lines[:120],
            "image_a_url": _pil_to_data_url(img_a) if img_a else None,
            "image_b_url": _pil_to_data_url(img_b) if img_b else None,
            "diff_image_url": diff_url,
        })

    return {
        "name_a": name_a,
        "name_b": name_b,
        "pages_a": count_a,
        "pages_b": count_b,
        "compared_pages": compared_pages,
        "truncated": max(count_a, count_b) > max_pages,
        "changed_pages": changed_pages,
        "total_added_lines": total_added,
        "total_removed_lines": total_removed,
        "pages": pages_out,
    }


def _srgb_icc_bytes() -> bytes:
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))
    return profile.tobytes()


def convert_to_pdfa(
    pdf_bytes: bytes,
    *,
    conformance: Literal["pdfa-1b", "pdfa-2b"] = "pdfa-2b",
    title: str | None = None,
) -> dict:
    """
    Convert a PDF into an archival PDF/A-1b or PDF/A-2b document:
    - Rebuilds clean object structure and subsets/cleans fonts via PyMuPDF
    - Embeds an sRGB IEC61966-2.1 ICC OutputIntent (/GTS_PDFA1)
    - Writes ISO PDF/A XMP identification metadata (pdfaid:part + pdfaid:conformance)
    - Strips forbidden archival features (encryption, JavaScript, Launch, EmbeddedFiles)
    """
    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise AppError("invalid_pdf", "Could not parse PDF for PDF/A conversion.", 422) from exc

    if doc.is_encrypted:
        raise AppError("encrypted_pdf", "Unlock this password-protected PDF before converting to PDF/A.", 422)

    page_count = len(doc)
    unembedded_fonts: set[str] = set()
    fonts_checked = 0
    for page in doc:
        for f in page.get_fonts(full=True):
            fonts_checked += 1
            xref = f[0]
            basefont = str(f[3] or f[4] or "Unknown")
            # Check if font object has an embedded FontFile stream
            try:
                f_str = doc.xref_object(xref, compressed=False)
                if "/FontFile" not in f_str and "/DescendantFonts" not in f_str:
                    unembedded_fonts.add(basefont)
            except Exception:
                pass

    try:
        doc.subset_fonts()
    except Exception:
        pass

    clean_bytes = doc.tobytes(garbage=3, clean=True, deflate=True)

    is_part_1 = conformance == "pdfa-1b"
    part_num = "1" if is_part_1 else "2"
    min_ver = "1.4" if is_part_1 else "1.7"
    removed_forbidden: list[str] = []

    with pikepdf.open(io.BytesIO(clean_bytes)) as pdf:
        root = pdf.Root
        for forbidden_key in ("/JavaScript", "/JS", "/OpenAction", "/AA", "/Launch", "/NeedsRendering"):
            if forbidden_key in root:
                del root[forbidden_key]
                removed_forbidden.append(forbidden_key)
        names = root.get("/Names")
        if isinstance(names, pikepdf.Dictionary):
            for bad_name in ("/JavaScript", "/EmbeddedFiles"):
                if bad_name in names:
                    del names[bad_name]
                    removed_forbidden.append(f"/Names{bad_name}")

        # Embed valid sRGB ICC OutputIntent for device-independent color archival
        icc_stream = pdf.make_stream(_srgb_icc_bytes())
        icc_stream["/N"] = 3
        icc_stream["/Alternate"] = pikepdf.Name("/DeviceRGB")

        output_intent = pikepdf.Dictionary(
            {
                "/Type": pikepdf.Name("/OutputIntent"),
                "/S": pikepdf.Name("/GTS_PDFA1"),
                "/OutputConditionIdentifier": pikepdf.String("sRGB IEC61966-2.1"),
                "/Info": pikepdf.String("sRGB IEC61966-2.1"),
                "/RegistryName": pikepdf.String("http://www.color.org"),
                "/DestOutputProfile": icc_stream,
            }
        )
        root["/OutputIntents"] = pikepdf.Array([output_intent])

        # Clean active JS actions in page annotations
        for pg in pdf.pages:
            annots = pg.get("/Annots")
            if isinstance(annots, pikepdf.Array):
                for annot in annots:
                    if isinstance(annot, pikepdf.Dictionary):
                        for a_key in ("/A", "/AA"):
                            if a_key in annot:
                                del annot[a_key]
                                removed_forbidden.append(f"annot{a_key}")

        # Stamp PDF/A XMP identification metadata
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        with pdf.open_metadata(set_pikepdf_as_editor=False) as meta:
            meta["pdfaid:part"] = part_num
            meta["pdfaid:conformance"] = "B"
            meta["xmp:CreatorTool"] = "Docera PDF/A Archiver"
            meta["xmp:ModifyDate"] = now_iso
            if title and title.strip():
                meta["dc:title"] = title.strip()

        out_buf = io.BytesIO()
        pdf.save(
            out_buf,
            min_version=min_ver,
            force_version=min_ver if is_part_1 else None,
            object_stream_mode=(
                pikepdf.ObjectStreamMode.disable
                if is_part_1
                else pikepdf.ObjectStreamMode.generate
            ),
        )
        pdfa_bytes = out_buf.getvalue()

    # Verify PDF/A metadata & OutputIntent on output bytes
    with pikepdf.open(io.BytesIO(pdfa_bytes)) as check_pdf:
        has_output_intent = (
            "/OutputIntents" in check_pdf.Root
            and len(check_pdf.Root["/OutputIntents"]) > 0
        )
        with check_pdf.open_metadata() as check_meta:
            verified_part = check_meta.get("pdfaid:part")
            verified_conf = check_meta.get("pdfaid:conformance")
        pdf_version = check_pdf.pdf_version

    warnings: list[str] = []
    if unembedded_fonts:
        warnings.append(
            "Some referenced fonts could not be fully embedded from system fonts: "
            + ", ".join(sorted(unembedded_fonts)[:5])
        )

    return {
        "bytes": pdfa_bytes,
        "conformance": conformance.upper(),
        "pdfaid_part": verified_part,
        "pdfaid_conformance": verified_conf,
        "pdf_version": pdf_version,
        "page_count": page_count,
        "icc_profile_embedded": has_output_intent,
        "fonts_checked": fonts_checked,
        "unembedded_fonts": sorted(unembedded_fonts),
        "removed_prohibited_items": sorted(set(removed_forbidden)),
        "warnings": warnings,
    }
