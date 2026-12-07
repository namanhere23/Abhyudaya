import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';

const require = createRequire(import.meta.url);
const FONTS = {
  latin: require.resolve('@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff'),
  latinBold: require.resolve('@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff'),
  deva: require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff'),
  devaBold:
    require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff'),
};

/** Devanagari letters, signs and dandas: these runs are set in the Devanagari font so conjuncts shape correctly. */
const DEVANAGARI = /\p{Script_Extensions=Devanagari}+/gu;

/** Splits text into runs by script. */
export function scriptRuns(text: string): { text: string; deva: boolean }[] {
  const out: { text: string; deva: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(DEVANAGARI)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index), deva: false });
    out.push({ text: m[0], deva: true });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), deva: false });
  return out;
}

export interface WriteOptions {
  size?: number;
  bold?: boolean;
  gap?: number;
  color?: string;
}

export interface PdfOptions {
  title: string;
  /** Printed at the foot of every page and kept in the document's Subject (FR-DSH-05). */
  watermark?: string;
  layout?: 'portrait' | 'landscape';
}

/**
 * An A4 document with Noto Sans for Latin and Devanagari text, so English and Hindi set correctly in one
 * line. `write` handles mixed scripts; `table` draws simple ruled tables; `finish` resolves the bytes.
 */
export function createPdf(o: PdfOptions) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: o.layout ?? 'portrait',
    margins: { top: 48, left: 48, right: 48, bottom: 64 },
    bufferPages: true,
    info: { Title: o.title, Subject: o.watermark ?? '', Creator: 'Khel Pragati' },
  });
  doc.registerFont('latin', FONTS.latin);
  doc.registerFont('latinBold', FONTS.latinBold);
  doc.registerFont('deva', FONTS.deva);
  doc.registerFont('devaBold', FONTS.devaBold);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const font = (deva: boolean, bold?: boolean) =>
    deva ? (bold ? 'devaBold' : 'deva') : bold ? 'latinBold' : 'latin';

  const write = (text: string, w: WriteOptions = {}) => {
    const parts = scriptRuns(text);
    doc.fillColor(w.color ?? '#1a1a1a');
    parts.forEach((p, i) => {
      doc.font(font(p.deva, w.bold)).fontSize(w.size ?? 10);
      doc.text(p.text, { continued: i < parts.length - 1 });
    });
    if (!parts.length) doc.text('');
    doc.moveDown(w.gap ?? 0.3);
  };

  /** One line of text in a box, each script in its own font; cut with an ellipsis when it does not fit. */
  const cell = (
    text: string,
    x: number,
    y: number,
    width: number,
    bold = false,
    align: 'left' | 'right' = 'left',
  ) => {
    doc.fontSize(8.5).fillColor('#1a1a1a');
    const measure = (t: string, deva: boolean) => doc.font(font(deva, bold)).widthOfString(t);
    let parts = scriptRuns(text);
    let total = parts.reduce((a, p) => a + measure(p.text, p.deva), 0);
    while (total > width && parts.length) {
      const last = parts[parts.length - 1]!;
      const cut = { ...last, text: `${[...last.text].slice(0, -2).join('')}…` };
      parts = cut.text.length > 1 ? [...parts.slice(0, -1), cut] : parts.slice(0, -1);
      total = parts.reduce((a, p) => a + measure(p.text, p.deva), 0);
    }
    let cx = align === 'right' ? x + width - total : x;
    for (const p of parts) {
      doc.font(font(p.deva, bold)).text(p.text, cx, y, { lineBreak: false });
      cx += measure(p.text, p.deva);
    }
  };

  /** A ruled table; the first column takes the remaining width. Breaks across pages, repeating the header. */
  const table = (
    columns: { label: string; width?: number; align?: 'left' | 'right' }[],
    rows: string[][],
  ) => {
    const left = doc.page.margins.left;
    const full = doc.page.width - left - doc.page.margins.right;
    const fixed = columns.slice(1).reduce((a, c) => a + (c.width ?? 70), 0);
    const widths = [full - fixed, ...columns.slice(1).map((c) => c.width ?? 70)];
    const rowH = 15;
    const header = () => {
      let x = left;
      const y = doc.y;
      columns.forEach((c, i) => {
        cell(c.label, x + 2, y + 3, widths[i]! - 4, true, c.align);
        x += widths[i]!;
      });
      doc
        .moveTo(left, y + rowH)
        .lineTo(left + full, y + rowH)
        .strokeColor('#888888')
        .lineWidth(0.6)
        .stroke();
      doc.y = y + rowH;
    };
    header();
    for (const r of rows) {
      if (doc.y + rowH > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        header();
      }
      let x = left;
      const y = doc.y;
      r.forEach((v, i) => {
        cell(v, x + 2, y + 3, widths[i]! - 4, false, columns[i]?.align);
        x += widths[i]!;
      });
      doc
        .moveTo(left, y + rowH)
        .lineTo(left + full, y + rowH)
        .strokeColor('#dddddd')
        .lineWidth(0.4)
        .stroke();
      doc.y = y + rowH;
    }
    doc.x = left;
    doc.moveDown(0.8);
  };

  const finish = () => {
    if (o.watermark) {
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const bottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.font('latin').fontSize(7).fillColor('#666666');
        doc.text(`${o.watermark}  ·  ${i + 1}/${range.count}`, doc.page.margins.left, doc.page.height - 36, {
          width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
          align: 'center',
          lineBreak: false,
        });
        doc.page.margins.bottom = bottom;
      }
    }
    doc.end();
    return done;
  };

  return { doc, write, table, finish };
}
