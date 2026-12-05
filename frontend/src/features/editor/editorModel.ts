export type EditorObjectKind =
  | 'text'
  | 'image'
  | 'signature'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'ink'
  | 'highlight'
  | 'underline'
  | 'strikeout'
  | 'note'
  | 'stamp';

export type FontFamilyOption = 'Helvetica' | 'TimesRoman' | 'Courier';
export type AlignOption = 'left' | 'center' | 'right' | 'justify';
export type ObjectAlignAction = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface EditorObject {
  id: string;
  kind: EditorObjectKind;
  pageIndex: number; // 0-based
  // Zoom-independent top-left coordinates in PDF points (72 pt = 1 inch)
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  color: string;
  fillColor?: string;
  strokeWidth?: number;
  // Text / Note / Stamp
  text?: string;
  fontFamily?: FontFamilyOption;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  linkUrl?: string;
  letterSpacing?: number;
  align?: AlignOption;
  lineHeight?: number;
  // Image / Signature
  imageDataUrl?: string;
  lockAspectRatio?: boolean;
  // Ink freehand points (relative to page top-left in PDF points)
  points?: { x: number; y: number }[];
  // Stamp preset
  stampLabel?: string;
}

export interface NativeTextSpan {
  id: string;
  bbox: [number, number, number, number];
  origin: [number, number];
  text: string;
  font: string;
  standard_font: string;
  font_size: number;
  color: string;
  flags: number;
  ascender: number;
  descender: number;
  is_subset: boolean;
  page: number; // 1-based
  link_url?: string;
}

export interface NativeTextRun {
  text: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  link_url?: string;
}

export interface NativeTextEdit {
  spanId: string;
  page: number; // 1-based
  bbox: [number, number, number, number];
  origin: [number, number];
  target_origin?: [number, number];
  original_text: string;
  new_text: string;
  font_name?: string;
  font_size?: number;
  color?: string;
  flags?: number;
  underline?: boolean;
  strikethrough?: boolean;
  link_url?: string;
  line_height?: number;
  align?: AlignOption;
  box_width?: number;
  runs?: NativeTextRun[];
}

export interface NativeImageItem {
  id: string;
  xref: number;
  bbox: [number, number, number, number];
  width: number;
  height: number;
  page: number;
}

export interface NativeImageEdit {
  kind: 'image';
  id: string;
  xref: number;
  page: number;
  bbox: [number, number, number, number];
  action: 'delete' | 'transform' | 'replace';
  target_bbox?: [number, number, number, number];
  image_data_url?: string;
}

export interface NativeTextBlock {
  id: string;
  bbox: [number, number, number, number];
  span: NativeTextSpan;
  lineHeightRatio: number;
  detectedAlign: AlignOption;
  lineCount: number;
  runs: NativeTextRun[];
}

function isSpanBold(fontName: string, flags: number): boolean {
  return Boolean(flags & 16) || /(^|[-_+\s])(bold|semibold|demibold|heavy|black)/i.test(fontName);
}

function isSpanItalic(fontName: string, flags: number): boolean {
  return Boolean(flags & 2) || /(italic|oblique)/i.test(fontName);
}

function baseFontFamilyKey(fontName: string): string {
  let clean = (fontName || '').trim();
  const plus = clean.indexOf('+');
  if (plus >= 0 && plus <= 7) clean = clean.slice(plus + 1);
  clean = clean.replace(/[-_](Regular|Bold|Italic|Oblique|SemiBold|DemiBold|Medium|Light|Thin|Heavy|Black|Book|MT|PS)+$/gi, '');
  clean = clean.replace(/(Bold|Italic|Oblique|SemiBold|Regular)$/gi, '');
  return clean.toLowerCase().replace(/[^a-z0-9]/g, '') || 'sans';
}

function isLinkLikeBlue(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return b >= 140 && b - r >= 45 && b >= g + 20;
}

function sameRunStyle(a: NativeTextRun, b: NativeTextRun): boolean {
  return (
    a.color.toLowerCase() === b.color.toLowerCase() &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    Boolean(a.underline) === Boolean(b.underline) &&
    (a.link_url || '') === (b.link_url || '')
  );
}

function appendRunSegment(runs: NativeTextRun[], seg: NativeTextRun): void {
  if (!seg.text) return;
  const last = runs[runs.length - 1];
  if (last && sameRunStyle(last, seg)) {
    last.text += seg.text;
  } else {
    runs.push({ ...seg });
  }
}

function rectsOverlap(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  return a[0] < b[2] - 1 && a[2] > b[0] + 1 && a[1] < b[3] - 1 && a[3] > b[1] + 1;
}

function parseSpanAddress(id: string): { block: number; line: number } {
  const m = /-b(\d+)-l(\d+)/.exec(id);
  return {
    block: m ? Number(m[1]) : 0,
    line: m ? Number(m[2]) : 0,
  };
}

function isBulletLine(text: string): boolean {
  return /^\s*(?:[•▪◦●○■□▸►–—-]|\([0-9០-៩]+\)|[0-9០-៩]+[.)])\s+/.test(text);
}

function detectParagraphAlignment(lines: NativeTextSpan[], boxLeft: number, boxRight: number): AlignOption {
  if (lines.length < 2) return 'left';
  const boxW = boxRight - boxLeft;
  if (boxW < 40) return 'left';

  const leftAligned = lines.every(l => Math.abs(l.bbox[0] - boxLeft) <= 10);
  const nonLastLines = lines.slice(0, -1);
  const rightFlushNonLast = nonLastLines.every(l => Math.abs(l.bbox[2] - boxRight) <= 10);
  const lastLine = lines[lines.length - 1];
  const lastIsShorter = (lastLine.bbox[2] - lastLine.bbox[0]) < boxW * 0.92;

  if (leftAligned && rightFlushNonLast && (nonLastLines.length >= 2 || lastIsShorter)) {
    return 'justify';
  }

  const boxCenter = (boxLeft + boxRight) / 2;
  const centerAligned = lines.every(l => Math.abs(((l.bbox[0] + l.bbox[2]) / 2) - boxCenter) <= 8);
  if (centerAligned && !leftAligned) return 'center';

  const rightAligned = lines.every(l => Math.abs(l.bbox[2] - boxRight) <= 8);
  if (rightAligned && !leftAligned) return 'right';

  return 'left';
}

/**
 * Join reflowable lines AND merge consecutive style runs seamlessly so inline bold/links survive paragraph wrapping.
 */
function joinReflowableParagraphRuns(
  lines: (NativeTextSpan & { _runs: NativeTextRun[] })[],
  boxWidth: number,
): { text: string; runs: NativeTextRun[] } {
  if (lines.length === 0) return { text: '', runs: [] };
  const outRuns: NativeTextRun[] = lines[0]._runs.map(r => ({ ...r }));

  // Compute median baseline step so wrapped lines with airy PDF leading don't get false hard breaks
  let typicalStep = 0;
  if (lines.length >= 3) {
    const dys = lines
      .slice(1)
      .map((l, idx) => l.origin[1] - lines[idx].origin[1])
      .filter(d => d > 0)
      .sort((a, b) => a - b);
    if (dys.length > 0) typicalStep = dys[Math.floor(dys.length / 2)];
  }

  for (let i = 1; i < lines.length; i++) {
    const prevSpan = lines[i - 1];
    const curSpan = lines[i];
    const prevW = prevSpan.bbox[2] - prevSpan.bbox[0];
    const dy = curSpan.origin[1] - prevSpan.origin[1];
    const vGap = curSpan.bbox[1] - prevSpan.bbox[3];

    const firstWord = curSpan.text.trim().split(/\s+/)[0] || '';
    const firstWordEstW = firstWord.length * prevSpan.font_size * 0.52;
    const remainingW = Math.max(0, boxWidth - prevW);
    const prevTrim = prevSpan.text.trim();
    const shortIntentionalLine =
      boxWidth > prevSpan.font_size * 10 &&
      prevW < boxWidth * 0.72 &&
      (/[.!?។៖:]$/.test(prevTrim) || remainingW > firstWordEstW + prevSpan.font_size * 1.2);
    const extraVerticalGap =
      typicalStep > 0 ? dy > typicalStep * 1.32 : vGap > prevSpan.font_size * 1.15;

    const isHardBreak =
      isBulletLine(curSpan.text) ||
      extraVerticalGap ||
      shortIntentionalLine;

    const trimmedFirst = curSpan._runs.map((r, rIdx) => (rIdx === 0 ? { ...r, text: r.text.replace(/^\s+/, '') } : { ...r }));
    const curJoined = trimmedFirst.map(r => r.text).join('');
    if (!curJoined) continue;

    const currentFullText = outRuns.map(r => r.text).join('');
    let sep = '';
    if (isHardBreak) {
      sep = '\n';
    } else {
      const prevEndsSpace = /\s$/.test(currentFullText);
      const prevEndsKhmer = /[\u1780-\u17FF\u19E0-\u19FF]$/.test(currentFullText);
      const nextStartsKhmer = /^[\u1780-\u17FF\u19E0-\u19FF]/.test(curJoined);
      if (!prevEndsSpace && !(prevEndsKhmer && nextStartsKhmer)) {
        sep = ' ';
      }
    }

    if (sep && outRuns.length > 0) {
      // Put separating space/newline onto the last run if it isn't an underlined/link run; otherwise attach before next run
      const last = outRuns[outRuns.length - 1];
      if (!last.underline && !last.link_url) {
        last.text += sep;
      } else if (trimmedFirst.length > 0) {
        trimmedFirst[0].text = `${sep}${trimmedFirst[0].text}`;
      }
    }

    for (const seg of trimmedFirst) {
      appendRunSegment(outRuns, seg);
    }
  }

  return {
    text: outRuns.map(r => r.text).join(''),
    runs: outRuns,
  };
}

/**
 * Merge fragmented PDF spans on the same line into whole readable lines with inline style runs,
 * then group compatible uniform-style lines into clean Acrobat/iLovePDF editable text boxes.
 */
export function buildEditableTextBlocks(rawSpans: NativeTextSpan[]): NativeTextBlock[] {
  if (!rawSpans.length) return [];

  // 1. Group spans into visual lines by baseline Y proximity
  const sortedByY = [...rawSpans].sort((a, b) => (a.origin[1] - b.origin[1]) || (a.bbox[0] - b.bbox[0]));
  const visualRows: NativeTextSpan[][] = [];
  for (const sp of sortedByY) {
    const lastRow = visualRows[visualRows.length - 1];
    if (lastRow) {
      const refY = lastRow[0].origin[1];
      const tol = Math.max(2.5, Math.min(lastRow[0].font_size, sp.font_size) * 0.35);
      if (Math.abs(sp.origin[1] - refY) <= tol && sp.page === lastRow[0].page) {
        lastRow.push(sp);
        continue;
      }
    }
    visualRows.push([sp]);
  }

  type MergedLine = NativeTextSpan & {
    _block: number;
    _runs: NativeTextRun[];
    _domBold: boolean;
    _domItalic: boolean;
    _domColor: string;
    _domFontKey: string;
  };

  const makeRun = (sp: NativeTextSpan, textOverride?: string): NativeTextRun => ({
    text: textOverride ?? sp.text,
    color: (sp.color || '#111827').toLowerCase(),
    bold: isSpanBold(sp.font, sp.flags),
    italic: isSpanItalic(sp.font, sp.flags),
    underline: Boolean(sp.link_url) || isLinkLikeBlue(sp.color),
    link_url: sp.link_url,
  });

  const finalizeLineMeta = (base: NativeTextSpan, blockNum: number, runs: NativeTextRun[]): MergedLine => {
    // Dominant style weighted by trimmed non-whitespace character count
    const scoreMap = new Map<string, { chars: number; bold: boolean; italic: boolean; color: string }>();
    for (const r of runs) {
      const chars = r.text.replace(/\s+/g, '').length || r.text.length;
      const k = `${r.bold ? 1 : 0}|${r.italic ? 1 : 0}|${r.color.toLowerCase()}`;
      const prevScore = scoreMap.get(k);
      if (prevScore) {
        prevScore.chars += chars;
      } else {
        scoreMap.set(k, { chars, bold: r.bold, italic: r.italic, color: r.color.toLowerCase() });
      }
    }
    let best = { chars: -1, bold: isSpanBold(base.font, base.flags), italic: isSpanItalic(base.font, base.flags), color: (base.color || '#111827').toLowerCase() };
    for (const entry of scoreMap.values()) {
      if (entry.chars > best.chars) best = entry;
    }
    let domFlags = base.flags & ~(16 | 2);
    if (best.bold) domFlags |= 16;
    if (best.italic) domFlags |= 2;

    return {
      ...base,
      flags: domFlags,
      color: best.color,
      _block: blockNum,
      _runs: runs,
      _domBold: best.bold,
      _domItalic: best.italic,
      _domColor: best.color,
      _domFontKey: baseFontFamilyKey(base.font),
    };
  };

  const mergedLines: MergedLine[] = [];
  for (const rowSpans of visualRows) {
    rowSpans.sort((a, b) => a.bbox[0] - b.bbox[0]);
    let curBase: NativeTextSpan = { ...rowSpans[0] };
    let curBlock = parseSpanAddress(rowSpans[0].id).block;
    let curRuns: NativeTextRun[] = [makeRun(rowSpans[0])];

    for (let i = 1; i < rowSpans.length; i++) {
      const nxt = rowSpans[i];
      const hGap = nxt.bbox[0] - curBase.bbox[2];
      const sameLineFlow =
        Math.abs(curBase.font_size - nxt.font_size) <= 1.2 &&
        hGap >= -4 &&
        hGap <= Math.max(18, curBase.font_size * 1.8);
      if (sameLineFlow) {
        const joiner =
          hGap > curBase.font_size * 0.18 && !curBase.text.endsWith(' ') && !nxt.text.startsWith(' ')
            ? ' '
            : '';
        if (joiner && curRuns.length > 0) {
          const tail = curRuns[curRuns.length - 1];
          if (!tail.underline && !tail.link_url) {
            tail.text += joiner;
          } else {
            appendRunSegment(curRuns, makeRun(nxt, joiner));
          }
        }
        appendRunSegment(curRuns, makeRun(nxt));
        curBase = {
          ...curBase,
          text: `${curBase.text}${joiner}${nxt.text}`,
          bbox: [
            Math.min(curBase.bbox[0], nxt.bbox[0]),
            Math.min(curBase.bbox[1], nxt.bbox[1]),
            Math.max(curBase.bbox[2], nxt.bbox[2]),
            Math.max(curBase.bbox[3], nxt.bbox[3]),
          ],
        };
      } else {
        mergedLines.push(finalizeLineMeta(curBase, curBlock, curRuns));
        curBase = { ...nxt };
        curBlock = parseSpanAddress(nxt.id).block;
        curRuns = [makeRun(nxt)];
      }
    }
    mergedLines.push(finalizeLineMeta(curBase, curBlock, curRuns));
  }

  // 2. Group lines into uniform-style, non-overlapping paragraphs & bullet lists
  mergedLines.sort((a, b) => (a.bbox[1] - b.bbox[1]) || (a.bbox[0] - b.bbox[0]));
  const rawGroups: MergedLine[][] = [];
  const groupBboxes: [number, number, number, number][] = [];

  for (const line of mergedLines) {
    let targetIdx = -1;
    for (let gIdx = rawGroups.length - 1; gIdx >= 0; gIdx--) {
      const group = rawGroups[gIdx];
      const prev = group[group.length - 1];
      const vGap = line.bbox[1] - prev.bbox[3];
      if (vGap > Math.max(24, prev.font_size * 2.2)) continue;

      // Strict style uniformity: never merge bold headings with regular body text, or mixed colors/sizes/fonts
      if (Math.abs(line.font_size - prev.font_size) > 0.6) continue;
      if (line._domBold !== prev._domBold || line._domItalic !== prev._domItalic) continue;
      if (line._domFontKey !== prev._domFontKey) continue;
      if (line._domColor !== prev._domColor) continue;

      const gBox = groupBboxes[gIdx];
      const groupLeft = gBox[0];
      const groupRight = gBox[2];
      const prevCenter = (prev.bbox[0] + prev.bbox[2]) / 2;
      const lineCenter = (line.bbox[0] + line.bbox[2]) / 2;

      const isAlignedLeft = Math.abs(line.bbox[0] - groupLeft) <= 6 || Math.abs(line.bbox[0] - prev.bbox[0]) <= 6;
      const isBulletHangingIndent =
        isBulletLine(prev.text) &&
        line.bbox[0] > prev.bbox[0] &&
        line.bbox[0] - prev.bbox[0] <= 20;
      const isCenteredStack =
        !isAlignedLeft &&
        Math.abs(lineCenter - prevCenter) <= 6 &&
        Math.abs(line.bbox[0] - prev.bbox[0]) > 4;

      if (!isAlignedLeft && !isBulletHangingIndent && !isCenteredStack) continue;

      const hDisjoint = line.bbox[0] > groupRight + 24 || line.bbox[2] < groupLeft - 24;
      if (hDisjoint) continue;

      const samePyMuPdfBlock = prev._block === line._block;
      const maxAllowGap = (isBulletLine(line.text) || isBulletLine(prev.text) || samePyMuPdfBlock)
        ? Math.max(16, prev.font_size * 2.15)
        : Math.max(14, prev.font_size * 1.85);
      if (vGap < -4 || vGap > maxAllowGap) continue;

      // Bounding box collision guard: reject merge if expanding group's rect swallows a right-side column/date
      const candBox: [number, number, number, number] = [
        Math.min(gBox[0], line.bbox[0]),
        Math.min(gBox[1], line.bbox[1]),
        Math.max(gBox[2], line.bbox[2]),
        Math.max(gBox[3], line.bbox[3]),
      ];
      let collides = false;
      for (let oIdx = 0; oIdx < groupBboxes.length; oIdx++) {
        if (oIdx === gIdx) continue;
        if (rectsOverlap(candBox, groupBboxes[oIdx])) {
          collides = true;
          break;
        }
      }
      if (collides) continue;

      targetIdx = gIdx;
      break;
    }

    if (targetIdx >= 0) {
      rawGroups[targetIdx].push(line);
      const curBox = groupBboxes[targetIdx];
      groupBboxes[targetIdx] = [
        Math.min(curBox[0], line.bbox[0]),
        Math.min(curBox[1], line.bbox[1]),
        Math.max(curBox[2], line.bbox[2]),
        Math.max(curBox[3], line.bbox[3]),
      ];
    } else {
      rawGroups.push([line]);
      groupBboxes.push([...line.bbox] as [number, number, number, number]);
    }
  }

  // 3. Build unified editable NativeTextBlock objects
  return rawGroups.map((lines, idx) => {
    const first = lines[0];
    const [minX, minY, maxX, maxY] = groupBboxes[idx];

    let lineHeightRatio = 1.28;
    if (lines.length >= 2) {
      const steps: number[] = [];
      for (let i = 1; i < lines.length; i++) {
        const dy = lines[i].origin[1] - lines[i - 1].origin[1];
        if (dy > first.font_size * 0.8 && dy < first.font_size * 2.6) {
          steps.push(dy / Math.max(6, first.font_size));
        }
      }
      if (steps.length > 0) {
        const avg = steps.reduce((a, b) => a + b, 0) / steps.length;
        lineHeightRatio = Math.max(1.05, Math.min(2.2, Math.round(avg * 100) / 100));
      }
    }

    const detectedAlign = detectParagraphAlignment(lines, minX, maxX);
    const joined = joinReflowableParagraphRuns(lines, maxX - minX);

    const unifiedSpan: NativeTextSpan = {
      ...first,
      id: `blk-${first.id}`,
      bbox: [minX, minY, maxX, maxY],
      origin: [...first.origin] as [number, number],
      text: joined.text,
    };

    return {
      id: unifiedSpan.id,
      bbox: unifiedSpan.bbox,
      span: unifiedSpan,
      lineHeightRatio,
      detectedAlign,
      lineCount: lines.length,
      runs: joined.runs,
    };
  });
}

export interface EditorHistory {
  past: EditorObject[][];
  present: EditorObject[];
  future: EditorObject[][];
}

export function createHistory(initial: EditorObject[] = []): EditorHistory {
  return { past: [], present: initial, future: [] };
}

export function commitHistory(history: EditorHistory, next: EditorObject[]): EditorHistory {
  return {
    past: [...history.past.slice(-49), history.present],
    present: next,
    future: [],
  };
}

export function undoHistory(history: EditorHistory): EditorHistory {
  if (!history.past.length) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory(history: EditorHistory): EditorHistory {
  if (!history.future.length) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, history.present],
    present: next,
    future: rest,
  };
}

export function duplicateEditorObjects(objects: EditorObject[], selectedIds: Set<string>): {
  next: EditorObject[];
  newIds: string[];
} {
  const clones: EditorObject[] = [];
  const newIds: string[] = [];
  for (const obj of objects) {
    if (selectedIds.has(obj.id)) {
      const id = `obj-${crypto.randomUUID()}`;
      newIds.push(id);
      clones.push({
        ...obj,
        id,
        x: obj.x + 14,
        y: obj.y + 14,
        points: obj.points?.map(pt => ({ x: pt.x + 14, y: pt.y + 14 })),
      });
    }
  }
  return { next: [...objects, ...clones], newIds };
}

export function alignEditorObjects(
  objects: EditorObject[],
  selectedIds: Set<string>,
  action: ObjectAlignAction,
  pageWidth = 612,
  pageHeight = 792,
): EditorObject[] {
  const targets = objects.filter(o => selectedIds.has(o.id));
  if (!targets.length) return objects;

  const minX = targets.length === 1 ? 0 : Math.min(...targets.map(t => t.x));
  const maxX = targets.length === 1 ? pageWidth : Math.max(...targets.map(t => t.x + t.width));
  const minY = targets.length === 1 ? 0 : Math.min(...targets.map(t => t.y));
  const maxY = targets.length === 1 ? pageHeight : Math.max(...targets.map(t => t.y + t.height));

  return objects.map(obj => {
    if (!selectedIds.has(obj.id)) return obj;
    switch (action) {
      case 'left':
        return { ...obj, x: minX };
      case 'center':
        return { ...obj, x: (minX + maxX - obj.width) / 2 };
      case 'right':
        return { ...obj, x: maxX - obj.width };
      case 'top':
        return { ...obj, y: minY };
      case 'middle':
        return { ...obj, y: (minY + maxY - obj.height) / 2 };
      case 'bottom':
        return { ...obj, y: maxY - obj.height };
    }
  });
}

export type ZOrderAction = 'bringForward' | 'sendBackward' | 'bringToFront' | 'sendToBack';

export function reorderZIndex(
  objects: EditorObject[],
  selectedIds: Set<string>,
  action: ZOrderAction,
): EditorObject[] {
  if (!selectedIds.size || objects.length <= 1) return objects;
  const result = [...objects];
  if (action === 'bringToFront') {
    const nonSelected = result.filter(o => !selectedIds.has(o.id));
    const selected = result.filter(o => selectedIds.has(o.id));
    return [...nonSelected, ...selected];
  }
  if (action === 'sendToBack') {
    const nonSelected = result.filter(o => !selectedIds.has(o.id));
    const selected = result.filter(o => selectedIds.has(o.id));
    return [...selected, ...nonSelected];
  }
  if (action === 'bringForward') {
    for (let i = result.length - 2; i >= 0; i--) {
      if (selectedIds.has(result[i].id) && !selectedIds.has(result[i + 1].id)) {
        const tmp = result[i];
        result[i] = result[i + 1];
        result[i + 1] = tmp;
      }
    }
    return result;
  }
  if (action === 'sendBackward') {
    for (let i = 1; i < result.length; i++) {
      if (selectedIds.has(result[i].id) && !selectedIds.has(result[i - 1].id)) {
        const tmp = result[i];
        result[i] = result[i - 1];
        result[i - 1] = tmp;
      }
    }
    return result;
  }
  return result;
}
