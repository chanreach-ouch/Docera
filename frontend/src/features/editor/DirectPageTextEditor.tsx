import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AlignOption, NativeTextRun, NativeTextSpan } from './editorModel';
import { wrapTextToWidth } from '../../services/textWrapper';
import { normalizeKhmerUnicode, repairLegacyKhmerArtifacts } from '../../services/khmerNormalizer';
import { cleanPdfFontName } from '../../services/fontResolver';

export interface DirectPageTextEditorProps {
  span: NativeTextSpan;
  scale: number;
  initialText: string;
  fontFamily: string;
  rawFontName?: string;
  initialRuns?: NativeTextRun[];
  fontSize: number;
  color: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textAlign?: AlignOption;
  lineHeightRatio?: number;
  initialBoxWidthPt?: number;
  initialTargetOrigin?: [number, number];
  initialClickPoint?: { clientX: number; clientY: number } | null;
  pageWidth: number;
  onCommit: (
    newText: string,
    boxWidthPt: number,
    targetOrigin: [number, number],
    runs?: NativeTextRun[],
  ) => void;
  onCancel: () => void;
  onChange: (newText: string) => void;
}

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function quoteFontToken(name: string): string {
  const t = name.trim().replace(/^['"]|['"]$/g, '');
  if (!t) return '';
  if (/^(sans-serif|serif|monospace|system-ui)$/i.test(t)) return t.toLowerCase();
  return /[\s]/.test(t) ? `'${t}'` : t;
}

function cleanPdfBaseFamily(rawFontName?: string): string {
  let clean = cleanPdfFontName(rawFontName);
  if (!clean) return '';
  clean = clean.replace(/[-_](Regular|Bold|Italic|Oblique|SemiBold|DemiBold|Medium|Light|Thin|Heavy|Black|Book|MT|PS)+$/gi, '');
  clean = clean.replace(/(Bold|Italic|Oblique|SemiBold|Regular)$/gi, '');
  clean = clean.replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return clean;
}

function buildEditorCssFontStack(fontFamily: string, rawFontName?: string): string {
  const parts: string[] = [];
  const pushUnique = (token: string) => {
    const q = quoteFontToken(token);
    if (q && !parts.includes(q)) parts.push(q);
  };

  const pdfBase = cleanPdfBaseFamily(rawFontName);
  const isKhmerStack = /khmer/i.test(fontFamily);
  if (isKhmerStack) {
    pushUnique(fontFamily);
    pushUnique('Khmer OS Battambang');
    pushUnique('Noto Sans Khmer');
    pushUnique('DM Sans Variable');
    pushUnique('sans-serif');
    return parts.join(', ');
  }

  if (pdfBase && !/^(helv|helvetica|arial|times|courier)/i.test(pdfBase)) {
    pushUnique(pdfBase);
  }
  const hasSerifOrMono = /times|serif|courier|mono/i.test(fontFamily);
  if (!hasSerifOrMono) {
    pushUnique('DM Sans Variable');
    pushUnique('Inter');
  }
  for (const item of fontFamily.split(',')) {
    pushUnique(item);
  }
  pushUnique('Khmer OS Battambang');
  pushUnique('Noto Sans Khmer');
  pushUnique('sans-serif');
  return parts.join(', ');
}

function sameRunMeta(a: NativeTextRun, b: NativeTextRun): boolean {
  return (
    a.color.toLowerCase() === b.color.toLowerCase() &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    Boolean(a.underline) === Boolean(b.underline) &&
    (a.link_url || '') === (b.link_url || '')
  );
}

function remapRunsToWrappedText(runs: NativeTextRun[], wrappedText: string): NativeTextRun[] {
  const charStyles: Omit<NativeTextRun, 'text'>[] = [];
  const rawChars: string[] = [];
  for (const r of runs) {
    const style = {
      color: r.color,
      bold: r.bold,
      italic: r.italic,
      underline: r.underline,
      link_url: r.link_url,
    };
    for (const ch of r.text) {
      rawChars.push(ch);
      charStyles.push(style);
    }
  }
  const out: NativeTextRun[] = [];
  const pushChar = (ch: string, style: Omit<NativeTextRun, 'text'>) => {
    const last = out[out.length - 1];
    const cleanStyle = ch === '\n' ? { ...style, underline: false } : style;
    if (last && sameRunMeta(last, { ...cleanStyle, text: '' })) {
      last.text += ch;
    } else {
      out.push({ text: ch, ...cleanStyle });
    }
  };

  let ri = 0;
  for (const wch of wrappedText) {
    if (ri < rawChars.length && rawChars[ri] === wch) {
      pushChar(wch, charStyles[ri]);
      ri++;
    } else if (wch === '\n' && ri < rawChars.length && /\s/.test(rawChars[ri])) {
      pushChar('\n', charStyles[ri]);
      ri++;
      while (ri < rawChars.length && rawChars[ri] === ' ') ri++;
    } else {
      const fallback = charStyles[Math.min(ri, Math.max(0, charStyles.length - 1))] || {
        color: '#111827',
        bold: false,
        italic: false,
      };
      pushChar(wch, fallback);
    }
  }
  return out;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const norm = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(norm, 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function sampleCanvasBackground(
  pageNumber: number,
  bbox: [number, number, number, number],
  scale: number,
  textColor: string,
): string {
  const [tr, tg, tb] = parseHexRgb(textColor || '#000000');
  const textLum = relativeLuminance(tr, tg, tb);
  const fallback = textLum > 0.55 ? '#1f2937' : '#ffffff';

  try {
    const pageEl = document.querySelector(`[data-page="${pageNumber}"]`);
    const canvas = pageEl?.querySelector('canvas') as HTMLCanvasElement | null;
    if (!canvas || !canvas.width || !canvas.height) return fallback;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;

    const dprX = canvas.width / Math.max(1, canvas.clientWidth || canvas.width);
    const dprY = canvas.height / Math.max(1, canvas.clientHeight || canvas.height);

    const x0 = Math.max(0, Math.min(canvas.width - 1, Math.round((bbox[0] * scale - 2) * dprX)));
    const y0 = Math.max(0, Math.min(canvas.height - 1, Math.round((bbox[1] * scale - 2) * dprY)));
    const x1 = Math.max(0, Math.min(canvas.width - 1, Math.round((bbox[2] * scale + 2) * dprX)));
    const y1 = Math.max(0, Math.min(canvas.height - 1, Math.round((bbox[3] * scale + 2) * dprY)));
    const xm = Math.round((x0 + x1) / 2);
    const ym = Math.round((y0 + y1) / 2);

    const pts = [
      [x0, y0], [xm, y0], [x1, y0],
      [x0, ym], [x1, ym],
      [x0, y1], [xm, y1], [x1, y1],
    ];

    let bestDist = -1;
    let bestRgb: [number, number, number] | null = null;
    for (const [px, py] of pts) {
      const data = ctx.getImageData(px, py, 1, 1).data;
      if (data[3] < 200) continue;
      const dist = Math.abs(data[0] - tr) + Math.abs(data[1] - tg) + Math.abs(data[2] - tb);
      if (dist > bestDist) {
        bestDist = dist;
        bestRgb = [data[0], data[1], data[2]];
      }
    }

    if (!bestRgb) return fallback;
    const bgLum = relativeLuminance(bestRgb[0], bestRgb[1], bestRgb[2]);
    const contrast = (Math.max(textLum, bgLum) + 0.05) / (Math.min(textLum, bgLum) + 0.05);
    if (contrast < 2.2) return fallback;
    return `rgb(${bestRgb[0]}, ${bestRgb[1]}, ${bestRgb[2]})`;
  } catch {
    return fallback;
  }
}

export const DirectPageTextEditor: React.FC<DirectPageTextEditorProps> = ({
  span,
  scale,
  initialText,
  fontFamily,
  rawFontName,
  initialRuns,
  fontSize,
  color,
  bold = false,
  italic = false,
  underline = false,
  strikethrough = false,
  textAlign = 'left',
  lineHeightRatio = 1.28,
  initialBoxWidthPt,
  initialTargetOrigin,
  initialClickPoint,
  pageWidth,
  onCommit,
  onCancel,
  onChange,
}) => {
  const [text, setText] = useState(() => repairLegacyKhmerArtifacts(initialText));
  const hasMixedRuns = Boolean(
    initialRuns &&
      initialRuns.length > 1 &&
      initialRuns.some(
        (r, i) =>
          i > 0 &&
          (r.color.toLowerCase() !== initialRuns[0].color.toLowerCase() ||
            r.bold !== initialRuns[0].bold ||
            r.italic !== initialRuns[0].italic ||
            Boolean(r.underline) !== Boolean(initialRuns[0].underline)),
      ),
  );
  const cssFontStack = buildEditorCssFontStack(fontFamily, rawFontName || span.font);
  const halfLeadingPt = Math.max(0, (lineHeightRatio - 1) * fontSize * 0.35);

  const rawSpanWidthPt = Math.max(28, span.bbox[2] - span.bbox[0]);
  const rawSpanHeightPt = Math.max(14, span.bbox[3] - span.bbox[1]);
  const isMultiLineOriginal = rawSpanHeightPt > fontSize * 1.75;

  const startOriginX = initialTargetOrigin ? initialTargetOrigin[0] : span.origin[0];
  const startOriginY = initialTargetOrigin ? initialTargetOrigin[1] : span.origin[1];
  const offsetDx = startOriginX - span.origin[0];
  const offsetDy = startOriginY - span.origin[1];

  const rightMarginPt = Math.max(24, Math.min(54, span.bbox[0]));
  const maxWidthPt = Math.max(rawSpanWidthPt + 24, pageWidth - rightMarginPt - (span.bbox[0] + offsetDx));

  const [boxLeftPt, setBoxLeftPt] = useState(span.bbox[0] + offsetDx);
  const [boxTopPt, setBoxTopPt] = useState(span.bbox[1] + offsetDy);
  const [boxWidthPt, setBoxWidthPt] = useState(() =>
    initialBoxWidthPt
      ? Math.max(48, Math.min(pageWidth - 18, initialBoxWidthPt))
      : isMultiLineOriginal
      ? Math.min(maxWidthPt, rawSpanWidthPt + 8)
      : Math.min(maxWidthPt, rawSpanWidthPt + 14),
  );
  const [userResizedWidth, setUserResizedWidth] = useState(Boolean(initialBoxWidthPt));
  const [inputHeightPx, setInputHeightPx] = useState(Math.max(18, rawSpanHeightPt * scale));
  const [backdropColor, setBackdropColor] = useState(() =>
    sampleCanvasBackground(span.page, span.bbox, scale, color),
  );

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const richRef = useRef<HTMLDivElement>(null);
  const resizeDragRef = useRef<{
    kind: 'resize' | 'move';
    dir?: HandleDir;
    startX: number;
    startY: number;
    origLeftPt: number;
    origTopPt: number;
    origWidthPt: number;
  } | null>(null);

  useLayoutEffect(() => {
    setBackdropColor(sampleCanvasBackground(span.page, span.bbox, scale, color));
  }, [span.page, span.bbox, scale, color]);

  // Populate rich inline-styled runs once on open (or when switching spans), keeping DOM untouched while typing
  useEffect(() => {
    if (!hasMixedRuns || !richRef.current || !initialRuns) return;
    const el = richRef.current;
    el.innerHTML = '';
    initialRuns.forEach((run, rIdx) => {
      const sp = document.createElement('span');
      sp.dataset.runIdx = String(rIdx);
      sp.style.color = run.color || color || '#111827';
      sp.style.fontWeight = run.bold ? '700' : '400';
      sp.style.fontStyle = run.italic ? 'italic' : 'normal';
      if (run.underline) sp.style.textDecoration = 'underline';
      sp.textContent = repairLegacyKhmerArtifacts(run.text);
      el.appendChild(sp);
    });
    el.focus();
    const applyClickCaret = () => {
      const sel = window.getSelection();
      if (!sel) return;
      if (initialClickPoint) {
        try {
          const docAny = document as unknown as {
            caretRangeFromPoint?: (x: number, y: number) => Range | null;
            caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
          };
          let range: Range | null = null;
          if (typeof docAny.caretRangeFromPoint === 'function') {
            range = docAny.caretRangeFromPoint(initialClickPoint.clientX, initialClickPoint.clientY);
          } else if (typeof docAny.caretPositionFromPoint === 'function') {
            const pos = docAny.caretPositionFromPoint(initialClickPoint.clientX, initialClickPoint.clientY);
            if (pos) {
              range = document.createRange();
              range.setStart(pos.offsetNode, pos.offset);
              range.collapse(true);
            }
          }
          if (range && el.contains(range.startContainer)) {
            sel.removeAllRanges();
            sel.addRange(range);
            return;
          }
        } catch {
          // fall back to placing caret at end
        }
      }
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    };
    requestAnimationFrame(applyClickCaret);
  }, [hasMixedRuns, span.id]);

  // Focus and place caret directly at the clicked character for single-style textarea
  useEffect(() => {
    if (hasMixedRuns) return;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    if (!initialClickPoint) {
      const len = el.value.length;
      el.setSelectionRange(len, len);
      return;
    }
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      try {
        const rect = target.getBoundingClientRect();
        const relX = Math.max(0, initialClickPoint.clientX - rect.left);
        const relY = Math.max(0, initialClickPoint.clientY - rect.top);
        const lineH = Math.max(8, fontSize * scale * lineHeightRatio);
        const visualLineIdx = Math.max(0, Math.floor(relY / lineH));

        // Build character offsets per wrapped visual line matching boxWidthPt
        const wrapped = wrapTextToWidth(target.value, {
          maxWidthPt: boxWidthPt,
          fontSizePt: fontSize,
          fontFamily: cssFontStack,
          bold,
          italic,
        });
        const vLines = wrapped.split('\n');
        const clampedLineIdx = Math.min(vLines.length - 1, visualLineIdx);
        let baseOffset = 0;
        for (let i = 0; i < clampedLineIdx; i++) {
          baseOffset += vLines[i].length + 1;
        }
        const lineText = vLines[clampedLineIdx] || '';
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        let colIdx = lineText.length;
        if (ctx) {
          ctx.font = `${bold ? '700 ' : ''}${italic ? 'italic ' : ''}${fontSize * scale}px ${cssFontStack}`;
          let prevW = 0;
          for (let c = 1; c <= lineText.length; c++) {
            const w = ctx.measureText(lineText.slice(0, c)).width;
            const mid = (prevW + w) / 2;
            if (relX <= mid) {
              colIdx = c - 1;
              break;
            }
            prevW = w;
          }
        }
        const caret = Math.max(0, Math.min(target.value.length, baseOffset + colIdx));
        target.setSelectionRange(caret, caret);
      } catch {
        const len = target.value.length;
        target.setSelectionRange(len, len);
      }
    });
  }, [hasMixedRuns, span.id]);

  // Handle horizontal / corner resize dragging & border-drag move smoothly while keeping focus
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = resizeDragRef.current;
      if (!drag) return;
      const dxPt = (e.clientX - drag.startX) / scale;
      const dyPt = (e.clientY - drag.startY) / scale;
      if (drag.kind === 'move') {
        setBoxLeftPt(Math.max(6, Math.min(pageWidth - 48, drag.origLeftPt + dxPt)));
        setBoxTopPt(Math.max(6, drag.origTopPt + dyPt));
        return;
      }
      const dir = drag.dir || 'e';
      const affectsRight = dir.includes('e');
      const affectsLeft = dir.includes('w');
      if (affectsRight) {
        const nextW = Math.max(48, Math.min(pageWidth - drag.origLeftPt - 12, drag.origWidthPt + dxPt));
        setBoxWidthPt(nextW);
        setUserResizedWidth(true);
      } else if (affectsLeft) {
        const maxShift = drag.origWidthPt - 48;
        const clampedDx = Math.max(-drag.origLeftPt + 12, Math.min(maxShift, dxPt));
        setBoxLeftPt(drag.origLeftPt + clampedDx);
        setBoxWidthPt(drag.origWidthPt - clampedDx);
        setUserResizedWidth(true);
      }
    };
    const onUp = () => {
      if (resizeDragRef.current) {
        resizeDragRef.current = null;
        if (hasMixedRuns) richRef.current?.focus();
        else textareaRef.current?.focus();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [scale, pageWidth, hasMixedRuns]);

  // Recalculate box height dynamically whenever text, width, font, or zoom changes
  useLayoutEffect(() => {
    if (!userResizedWidth && !isMultiLineOriginal) {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.font = `${bold ? '700 ' : ''}${italic ? 'italic ' : ''}${fontSize}px ${cssFontStack}`;
          const lines = text.split('\n');
          const widest = Math.max(...lines.map(l => ctx.measureText(l || ' ').width));
          const neededPt = Math.ceil(widest) + 10;
          const nextPt = Math.min(maxWidthPt, Math.max(rawSpanWidthPt + 10, neededPt));
          if (Math.abs(nextPt - boxWidthPt) > 1) {
            setBoxWidthPt(nextPt);
          }
        }
      } catch {
        // fallback keeps current width
      }
    }

    const activeEl: HTMLElement | null = hasMixedRuns ? richRef.current : textareaRef.current;
    if (activeEl) {
      const targetPx = Math.max(36, boxWidthPt * scale);
      activeEl.style.width = `${targetPx}px`;
      activeEl.style.height = 'auto';
      const minLineH = Math.max(16, fontSize * scale * lineHeightRatio);
      const nextH = Math.max(minLineH, activeEl.scrollHeight + 2);
      setInputHeightPx(nextH);
    }
  }, [text, cssFontStack, fontSize, bold, italic, scale, boxWidthPt, lineHeightRatio, userResizedWidth, isMultiLineOriginal, maxWidthPt, rawSpanWidthPt, hasMixedRuns]);

  function extractEditedRichRuns(): { rawText: string; runs: NativeTextRun[] } | null {
    if (!hasMixedRuns || !richRef.current || !initialRuns) return null;
    const collected: NativeTextRun[] = [];
    const appendSeg = (txt: string, style: Omit<NativeTextRun, 'text'>) => {
      const normalized = normalizeKhmerUnicode(txt);
      if (!normalized) return;
      const last = collected[collected.length - 1];
      if (last && sameRunMeta(last, { ...style, text: '' })) {
        last.text += normalized;
      } else {
        collected.push({ text: normalized, ...style });
      }
    };

    const walk = (node: Node, activeIdx: number) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const base = initialRuns[activeIdx] || initialRuns[0];
        appendSeg(node.textContent || '', {
          color: base?.color || color || '#111827',
          bold: base?.bold ?? bold,
          italic: base?.italic ?? italic,
          underline: base?.underline ?? underline,
          link_url: base?.link_url,
        });
        return;
      }
      if (node instanceof HTMLElement) {
        const idxAttr = node.dataset.runIdx;
        const nextIdx = idxAttr !== undefined ? Number(idxAttr) : activeIdx;
        if (node.tagName === 'BR') {
          const base = initialRuns[nextIdx] || initialRuns[0];
          appendSeg('\n', {
            color: base?.color || color || '#111827',
            bold: base?.bold ?? bold,
            italic: base?.italic ?? italic,
            underline: false,
            link_url: base?.link_url,
          });
          return;
        }
        const isBlockTag = node.tagName === 'DIV' || node.tagName === 'P';
        if (isBlockTag && collected.length > 0 && !collected[collected.length - 1].text.endsWith('\n')) {
          const base = initialRuns[nextIdx] || initialRuns[0];
          appendSeg('\n', {
            color: base?.color || color || '#111827',
            bold: base?.bold ?? bold,
            italic: base?.italic ?? italic,
            underline: false,
          });
        }
        node.childNodes.forEach(child => walk(child, nextIdx));
      }
    };

    richRef.current.childNodes.forEach((child, cIdx) => {
      if (child instanceof HTMLElement && (child.tagName === 'DIV' || child.tagName === 'P') && cIdx > 0 && collected.length > 0 && !collected[collected.length - 1].text.endsWith('\n')) {
        const base = initialRuns[0];
        appendSeg('\n', { color: base.color, bold: base.bold, italic: base.italic, underline: false });
      }
      walk(child, 0);
    });

    const rawText = collected.map(r => r.text).join('');
    return { rawText, runs: collected };
  }

  function handleCommit() {
    const nextOriginX = span.origin[0] + (boxLeftPt - span.bbox[0]);
    const nextOriginY = span.origin[1] + (boxTopPt - span.bbox[1]);

    const rich = extractEditedRichRuns();
    if (rich) {
      const wrapped = wrapTextToWidth(rich.rawText, {
        maxWidthPt: boxWidthPt,
        fontSizePt: fontSize,
        fontFamily: cssFontStack,
        bold,
        italic,
      });
      const wrappedRuns = remapRunsToWrappedText(rich.runs, wrapped);
      onCommit(wrapped, boxWidthPt, [nextOriginX, nextOriginY], wrappedRuns);
      return;
    }

    const wrapped = wrapTextToWidth(text, {
      maxWidthPt: boxWidthPt,
      fontSizePt: fontSize,
      fontFamily: cssFontStack,
      bold,
      italic,
    });
    onCommit(wrapped, boxWidthPt, [nextOriginX, nextOriginY]);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    e.stopPropagation();

    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
      return;
    }

    // Ctrl/Cmd + Enter commits; plain Enter inserts a paragraph line break like Word / Acrobat
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleCommit();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      handleCommit();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.stopPropagation();
    }
  }

  function handleBlur(e: React.FocusEvent<HTMLElement>) {
    const nextTarget = e.relatedTarget as HTMLElement | null;
    if (
      resizeDragRef.current ||
      nextTarget?.closest('.properties-panel') ||
      nextTarget?.closest('.contextual-text-toolbar')
    ) {
      return;
    }
    handleCommit();
  }

  const widthPx = Math.max(36, boxWidthPt * scale);
  const handles: HandleDir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  const commonTextStyle: React.CSSProperties = {
    width: widthPx,
    height: inputHeightPx,
    backgroundColor: 'transparent',
    border: 'none',
    outline: 'none',
    boxSizing: 'border-box',
    margin: 0,
    padding: 0,
    fontFamily: cssFontStack,
    fontSize: `${fontSize * scale}px`,
    fontWeight: bold ? 700 : 400,
    fontStyle: italic ? 'italic' : 'normal',
    textDecoration: [underline ? 'underline' : '', strikethrough ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
    lineHeight: lineHeightRatio,
    color: color || '#111827',
    textAlign,
    caretColor: color || 'var(--primary, #294FD0)',
    letterSpacing: 'normal',
    whiteSpace: 'pre-wrap',
    wordBreak: 'normal',
    overflowWrap: 'break-word',
    overflow: 'hidden',
    display: 'block',
  };

  return (
    <div
      className="unified-paragraph-editor-box"
      style={{
        position: 'absolute',
        left: Math.max(0, boxLeftPt * scale - 5),
        top: Math.max(0, (boxTopPt - halfLeadingPt) * scale - 3),
        width: widthPx + 10,
        height: inputHeightPx + 6,
        padding: '3px 5px',
        boxSizing: 'border-box',
        backgroundColor: backdropColor,
        zIndex: 60,
      }}
      onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
    >
      {/* Top drag-bar strip to reposition the paragraph box */}
      <div
        className="para-move-bar"
        title="Drag to move text block"
        onPointerDown={e => {
          e.preventDefault();
          e.stopPropagation();
          resizeDragRef.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origLeftPt: boxLeftPt,
            origTopPt: boxTopPt,
            origWidthPt: boxWidthPt,
          };
        }}
      />
      {hasMixedRuns ? (
        <div
          ref={richRef}
          role="textbox"
          aria-multiline="true"
          aria-label="Direct rich paragraph text editor"
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          className="direct-page-inline-input direct-page-inline-rich"
          style={commonTextStyle}
          onInput={e => {
            const plain = normalizeKhmerUnicode((e.currentTarget.innerText || '').replace(/\r\n/g, '\n'));
            setText(plain);
            onChange(plain);
          }}
          onPaste={e => {
            e.preventDefault();
            const pasted = e.clipboardData?.getData('text/plain') || '';
            if (pasted) {
              document.execCommand('insertText', false, pasted);
            }
          }}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        />
      ) : (
        <textarea
          ref={textareaRef}
          rows={1}
          className="direct-page-inline-input direct-page-inline-textarea"
          value={text}
          aria-label="Direct paragraph text editor"
          autoFocus
          spellCheck={false}
          onChange={e => {
            const cleaned = normalizeKhmerUnicode(e.target.value);
            setText(cleaned);
            onChange(cleaned);
          }}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          style={{
            ...commonTextStyle,
            resize: 'none',
          }}
        />
      )}

      {/* 8 Adobe Acrobat / Canva-style resize handles */}
      {handles.map(dir => (
        <div
          key={dir}
          className={`para-resize-handle handle-${dir}`}
          title={dir.includes('e') || dir.includes('w') ? 'Drag to resize paragraph width' : 'Paragraph boundary'}
          onPointerDown={e => {
            e.preventDefault();
            e.stopPropagation();
            resizeDragRef.current = {
              kind: 'resize',
              dir,
              startX: e.clientX,
              startY: e.clientY,
              origLeftPt: boxLeftPt,
              origTopPt: boxTopPt,
              origWidthPt: boxWidthPt,
            };
          }}
        />
      ))}
    </div>
  );
};
