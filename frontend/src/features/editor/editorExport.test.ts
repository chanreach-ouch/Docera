import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  alignEditorObjects,
  buildEditableTextBlocks,
  commitHistory,
  createHistory,
  duplicateEditorObjects,
  redoHistory,
  reorderZIndex,
  undoHistory,
  type EditorObject,
  type NativeTextSpan,
} from './editorModel';
import { customizePdf, exportEditedPdf } from './editorExport';

async function makeBlankPdf(pages = 2): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([612, 792]);
  return doc.save();
}

describe('editorModel and editorExport (M3/M4)', () => {
  it('supports undo, redo, duplication, and alignment commands', () => {
    const objA: EditorObject = {
      id: 'a',
      kind: 'rect',
      pageIndex: 0,
      x: 40,
      y: 50,
      width: 100,
      height: 40,
      rotation: 0,
      opacity: 1,
      color: '#163f3b',
    };
    let hist = createHistory([]);
    hist = commitHistory(hist, [objA]);
    expect(hist.present).toHaveLength(1);

    const dup = duplicateEditorObjects(hist.present, new Set(['a']));
    hist = commitHistory(hist, dup.next);
    expect(hist.present).toHaveLength(2);

    const aligned = alignEditorObjects(hist.present, new Set(hist.present.map(o => o.id)), 'left');
    expect(aligned[0].x).toBe(40);
    expect(aligned[1].x).toBe(40);

    // Test Z-order manipulation
    const objB = hist.present[1];
    const toBack = reorderZIndex(hist.present, new Set([objB.id]), 'sendToBack');
    expect(toBack[0].id).toBe(objB.id);
    const toFront = reorderZIndex(toBack, new Set([objA.id]), 'bringToFront');
    expect(toFront[toFront.length - 1].id).toBe(objA.id);

    hist = undoHistory(hist);
    expect(hist.present).toHaveLength(1);
    hist = redoHistory(hist);
    expect(hist.present).toHaveLength(2);
  });

  it('exports text, shapes, ink, and standards-compatible PDF /Annots annotations', async () => {
    const src = await makeBlankPdf(1);
    const objects: EditorObject[] = [
      {
        id: 't1',
        kind: 'text',
        pageIndex: 0,
        x: 72,
        y: 80,
        width: 240,
        height: 30,
        rotation: 0,
        opacity: 1,
        color: '#1c302e',
        text: 'Docera Contract',
        fontFamily: 'Helvetica',
        fontSize: 16,
      },
      {
        id: 'h1',
        kind: 'highlight',
        pageIndex: 0,
        x: 72,
        y: 120,
        width: 160,
        height: 18,
        rotation: 0,
        opacity: 0.4,
        color: '#f5c542',
        text: 'Highlighted clause',
      },
      {
        id: 'n1',
        kind: 'note',
        pageIndex: 0,
        x: 300,
        y: 120,
        width: 24,
        height: 24,
        rotation: 0,
        opacity: 1,
        color: '#f5c542',
        text: 'Check signature date',
      },
      {
        id: 's1',
        kind: 'stamp',
        pageIndex: 0,
        x: 360,
        y: 200,
        width: 120,
        height: 36,
        rotation: 0,
        opacity: 1,
        color: '#23665a',
        stampLabel: 'APPROVED',
      },
    ];

    const out = await exportEditedPdf(src, objects);
    const reopened = await PDFDocument.load(out);
    expect(reopened.getPageCount()).toBe(1);

    const annots = reopened.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    expect(annots).toBeDefined();
    expect(annots!.size()).toBe(3);

    const subtypes = [];
    for (let i = 0; i < annots!.size(); i++) {
      const dict = annots!.lookup(i, PDFDict);
      subtypes.push(dict.get(PDFName.of('Subtype'))?.toString());
    }
    expect(subtypes).toEqual(['/Highlight', '/Text', '/Stamp']);
  });

  it('applies watermarks, page numbers, headers/footers, and crop margins cleanly', async () => {
    const src = await makeBlankPdf(2);
    const out = await customizePdf(src, {
      watermarkText: 'CONFIDENTIAL',
      watermarkPosition: 'center',
      headerText: 'Docera Audit Copy',
      footerText: 'Internal Only',
      pageNumbers: { enabled: true, position: 'bottom-right', format: 'of_total', startAt: 1, fontSize: 10 },
      cropMarginPt: 20,
    });

    const reopened = await PDFDocument.load(out);
    expect(reopened.getPageCount()).toBe(2);
    const crop = reopened.getPage(0).getCropBox();
    expect(crop.x).toBe(20);
    expect(crop.width).toBe(612 - 40);
  });

  it('groups multi-line justified paragraphs and mixed Khmer/English content into unified editable blocks', () => {
    const spans: NativeTextSpan[] = [
      {
        id: 'p1-b0-l0-s0',
        bbox: [72, 60, 260, 78],
        origin: [72, 74],
        text: 'Summary Heading',
        font: 'Helvetica-Bold',
        standard_font: 'helv-bold',
        font_size: 16,
        color: '#111827',
        flags: 16,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b1-l0-s0',
        bbox: [72, 92, 520, 105],
        origin: [72, 102],
        text: 'Third-year Data Science and AI',
        font: 'Helvetica',
        standard_font: 'helv',
        font_size: 11,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b1-l1-s0',
        bbox: [72, 108, 520, 121],
        origin: [72, 118],
        text: 'Engineering student with hands-on',
        font: 'Helvetica',
        standard_font: 'helv',
        font_size: 11,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b1-l2-s0',
        bbox: [72, 124, 340, 137],
        origin: [72, 134],
        text: 'experience building RAG systems.',
        font: 'Helvetica',
        standard_font: 'helv',
        font_size: 11,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b2-l0-s0',
        bbox: [72, 160, 290, 174],
        origin: [72, 171],
        text: 'ក្នុងបរិបទនៃការសិក្សា',
        font: 'KhmerOSBattambang',
        standard_font: 'KhmerOSBattambang',
        font_size: 12,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
      {
        id: 'p1-b2-l1-s0',
        bbox: [72, 178, 320, 192],
        origin: [72, 189],
        text: 'និងស្រាវជ្រាវ Data Science',
        font: 'KhmerOSBattambang',
        standard_font: 'KhmerOSBattambang',
        font_size: 12,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
    ];

    const blocks = buildEditableTextBlocks(spans);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].span.text).toBe('Summary Heading');
    expect(blocks[1].lineCount).toBe(3);
    expect(blocks[1].detectedAlign).toBe('justify');
    expect(blocks[1].lineHeightRatio).toBeCloseTo(1.45, 2);
    expect(blocks[1].span.text).toBe('Third-year Data Science and AI Engineering student with hands-on experience building RAG systems.');
    expect(blocks[2].lineCount).toBe(2);
    expect(blocks[2].span.text).toBe('ក្នុងបរិបទនៃការសិក្សានិងស្រាវជ្រាវ Data Science');
  });

  it('groups bullet lists with newlines, merges inline link spans, and separates distant columns', () => {
    const spans: NativeTextSpan[] = [
      // Left-column bullet list (contiguous bullets preserved with \n)
      {
        id: 'p1-b1-l0-s0',
        bbox: [42, 260, 110, 272],
        origin: [42, 270],
        text: '• Python',
        font: 'Inter',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b1-l1-s0',
        bbox: [42, 276, 150, 288],
        origin: [42, 286],
        text: '• SQL & PostgreSQL',
        font: 'Inter',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b1-l2-s0',
        bbox: [42, 292, 162, 304],
        origin: [42, 302],
        text: '• FastAPI & REST APIs',
        font: 'Inter',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      // Mixed-color inline link on same Y baseline
      {
        id: 'p1-b2-l0-s0',
        bbox: [42, 200, 78, 212],
        origin: [42, 210],
        text: 'Linkin:',
        font: 'Inter',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b2-l0-s1',
        bbox: [82, 200, 134, 212],
        origin: [82, 210],
        text: 'Click Here',
        font: 'Inter',
        standard_font: 'helv',
        font_size: 10,
        color: '#294FD0',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      // Left job title + distant right-aligned date on same Y baseline
      {
        id: 'p1-b3-l0-s0',
        bbox: [220, 200, 395, 212],
        origin: [220, 210],
        text: 'AI Engineer — Scholarar Cambodia',
        font: 'Inter-Bold',
        standard_font: 'helv-bold',
        font_size: 11,
        color: '#111827',
        flags: 16,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
      {
        id: 'p1-b3-l0-s1',
        bbox: [472, 200, 565, 212],
        origin: [472, 210],
        text: 'Nov 2025 - Mar 2026',
        font: 'Inter',
        standard_font: 'helv',
        font_size: 10,
        color: '#4B5563',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: false,
        page: 1,
      },
    ];

    const blocks = buildEditableTextBlocks(spans);
    const bulletBlock = blocks.find(b => b.span.text.includes('Python'));
    const linkBlock = blocks.find(b => b.span.text.includes('Linkin:'));
    const titleBlock = blocks.find(b => b.span.text.includes('AI Engineer'));
    const dateBlock = blocks.find(b => b.span.text.includes('Nov 2025'));

    expect(bulletBlock).toBeDefined();
    expect(bulletBlock!.span.text).toBe('• Python\n• SQL & PostgreSQL\n• FastAPI & REST APIs');
    expect(bulletBlock!.lineCount).toBe(3);

    expect(linkBlock).toBeDefined();
    expect(linkBlock!.span.text).toBe('Linkin: Click Here');
    expect(linkBlock!.runs).toHaveLength(2);
    expect(linkBlock!.runs[1].color).toBe('#294fd0');

    expect(titleBlock).toBeDefined();
    expect(dateBlock).toBeDefined();
    expect(titleBlock!.id).not.toBe(dateBlock!.id);
  });

  it('keeps bold job headings separate from indented regular bullets, dates, and preserves inline blue link runs', () => {
    const spans: NativeTextSpan[] = [
      {
        id: 'p1-b4-l0-s0',
        bbox: [215, 580, 410, 593],
        origin: [215, 590],
        text: 'ICT Assistant — CamTech University Assistant',
        font: 'Poppins-Bold',
        standard_font: 'helv-bold',
        font_size: 10,
        color: '#24262B',
        flags: 16,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
      {
        id: 'p1-b4-l0-s1',
        bbox: [515, 580, 555, 593],
        origin: [515, 590],
        text: 'Dec 2024',
        font: 'Poppins-Regular',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
      {
        id: 'p1-b4-l1-s0',
        bbox: [235, 599, 550, 607],
        origin: [235, 606],
        text: 'Automated data cleaning/visualization using Python, Power BI, and Excel,',
        font: 'Poppins-Regular',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
      {
        id: 'p1-b4-l2-s0',
        bbox: [235, 615, 418, 623],
        origin: [235, 622],
        text: 'while supporting library barcode operations.',
        font: 'Poppins-Regular',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
      {
        id: 'p1-b4-l2-s1',
        bbox: [422, 615, 446, 623],
        origin: [422, 622],
        text: 'Here',
        font: 'Poppins-Bold',
        standard_font: 'helv-bold',
        font_size: 10,
        color: '#294FD0',
        flags: 16,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
        link_url: 'https://example.org',
      },
    ];

    const blocks = buildEditableTextBlocks(spans);
    expect(blocks).toHaveLength(3);

    const heading = blocks.find(b => b.span.text.includes('ICT Assistant'))!;
    const date = blocks.find(b => b.span.text === 'Dec 2024')!;
    const body = blocks.find(b => b.span.text.includes('Automated data cleaning'))!;

    // Heading stays bold & compact on left without covering Dec 2024
    expect(heading.span.text).toBe('ICT Assistant — CamTech University Assistant');
    expect(Boolean(heading.span.flags & 16)).toBe(true);
    expect(heading.bbox[2]).toBeLessThan(date.bbox[0]);

    // Indented body paragraph stays regular weight (un-bolded) & keeps blue underlined 'Here' run
    expect(body.lineCount).toBe(2);
    expect(Boolean(body.span.flags & 16)).toBe(false);
    expect(body.bbox[0]).toBe(235);
    expect(body.span.text).toBe(
      'Automated data cleaning/visualization using Python, Power BI, and Excel, while supporting library barcode operations. Here',
    );
    expect(body.runs).toHaveLength(2);
    expect(body.runs[0].bold).toBe(false);
    expect(body.runs[1].text).toBe('Here');
    expect(body.runs[1].color).toBe('#294fd0');
    expect(body.runs[1].underline).toBe(true);

    // Airy line leading (8pt gap on 10pt font) still flows continuously without inserting a false newline
    const airyBlocks = buildEditableTextBlocks([
      {
        id: 'p1-b5-l0-s0',
        bbox: [235, 100, 540, 110],
        origin: [235, 108],
        text: 'Automated data cleaning/visualization using Python, Power BI, and Excel,',
        font: 'DMSans-Regular',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
      {
        id: 'p1-b5-l1-s0',
        bbox: [235, 118, 445, 128],
        origin: [235, 126],
        text: 'while supporting library barcode operations.',
        font: 'DMSans-Regular',
        standard_font: 'helv',
        font_size: 10,
        color: '#24262B',
        flags: 0,
        ascender: 0.8,
        descender: -0.2,
        is_subset: true,
        page: 1,
      },
    ]);
    expect(airyBlocks).toHaveLength(1);
    expect(airyBlocks[0].span.text).toBe(
      'Automated data cleaning/visualization using Python, Power BI, and Excel, while supporting library barcode operations.',
    );
  });

  it('exports styled text with bold, italic, underline, strikethrough, justify, and URI link annotations', async () => {
    const src = await makeBlankPdf(1);
    const out = await exportEditedPdf(src, [
      {
        id: 'styled-1',
        kind: 'text',
        pageIndex: 0,
        x: 72,
        y: 80,
        width: 300,
        height: 48,
        rotation: 0,
        opacity: 1,
        color: '#294FD0',
        text: 'Docera formatted paragraph\nSecond line',
        fontFamily: 'TimesRoman',
        fontSize: 12,
        bold: true,
        italic: true,
        underline: true,
        strikethrough: true,
        align: 'justify',
        linkUrl: 'https://example.org/docera',
      },
    ]);
    const reopened = await PDFDocument.load(out);
    const annots = reopened.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    expect(annots).toBeDefined();
    expect(annots!.size()).toBe(1);
    const dict = annots!.lookup(0, PDFDict);
    expect(dict.get(PDFName.of('Subtype'))?.toString()).toBe('/Link');
  });
});
