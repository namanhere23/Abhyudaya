import { createHmac } from 'node:crypto';
import QRCode from 'qrcode';
import {
  formatDateIST,
  formatQrPayload,
  journeyPath,
  parseQrPayload,
  qrSigningInput,
  type Sex,
} from '@khel/core';
import { safeEqualHex } from '../../lib/canonical';

const SIG_LENGTH = 16;

/** Signs and checks ID-card QR codes (FR-REG-02). The secret comes from QR_SIGNING_SECRET. */
export class QrService {
  constructor(
    private readonly secret: string,
    private readonly webOrigin: string,
  ) {}

  journeyUrl(humanId: string): string {
    return new URL('/#' + journeyPath(this.payload(humanId)), this.webOrigin).href;
  }

  private sign(humanId: string): string {
    return createHmac('sha256', this.secret)
      .update(qrSigningInput(humanId))
      .digest('base64url')
      .slice(0, SIG_LENGTH);
  }

  payload(humanId: string): string {
    return formatQrPayload(humanId, this.sign(humanId));
  }

  /** The permanent ID on a genuine card, or null for a forged, altered or foreign code. */
  verify(text: string): string | null {
    const parsed = parseQrPayload(text);
    if (!parsed) return null;
    const expected = Buffer.from(this.sign(parsed.humanId)).toString('hex');
    return safeEqualHex(Buffer.from(parsed.sig).toString('hex'), expected) ? parsed.humanId : null;
  }
}

export interface CardData {
  kind: 'athlete' | 'coach';
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  dateOfBirth: string | null;
  sex: Sex;
  sport: { en: string; hi: string } | null;
  institution: { en: string; hi: string | null } | null;
  qrPayload: string;
}

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const SEX_LABEL: Record<Sex, [string, string]> = {
  F: ['Female', 'महिला'],
  M: ['Male', 'पुरुष'],
  X: ['Other', 'अन्य'],
};
const FONT = "'Noto Sans','Noto Sans Devanagari','Nirmala UI',Mangal,sans-serif";

/**
 * Printable bilingual ID card at ID-1 size (85.6 × 54 mm, 10 units per mm). Plain SVG: prints from any
 * browser to paper or PDF, and the QR stays sharp at any scale.
 */
export async function cardSvg(c: CardData): Promise<string> {
  const qr = (
    await QRCode.toString(c.qrPayload, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 })
  ).replace('<svg ', '<svg x="596" y="150" width="230" height="230" ');
  const role = c.kind === 'athlete' ? ['Athlete', 'खिलाड़ी'] : ['Coach', 'प्रशिक्षक'];
  const line = (y: number, label: string, value: string) =>
    `<text x="32" y="${y}" font-size="19" fill="#475569">${esc(label)}</text>` +
    `<text x="200" y="${y}" font-size="21" font-weight="600" fill="#0f172a">${esc(value)}</text>`;
  const rows: string[] = [];
  let y = 268;
  if (c.dateOfBirth) {
    rows.push(line(y, 'DOB / जन्म तिथि', formatDateIST(c.dateOfBirth)));
    y += 36;
  }
  rows.push(line(y, 'Sex / लिंग', SEX_LABEL[c.sex].join(' / ')));
  y += 36;
  if (c.sport) {
    rows.push(line(y, 'Sport / खेल', `${c.sport.en} / ${c.sport.hi}`));
    y += 36;
  }
  if (c.institution) rows.push(line(y, 'Centre / केंद्र', c.institution.en));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 856 540" width="85.6mm" height="54mm" font-family="${FONT}" role="img" aria-label="${esc(`${role[0]} card ${c.humanId} ${c.nameEn}`)}">
<rect width="856" height="540" rx="32" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
<rect width="856" height="96" rx="32" fill="#1e3a8a"/><rect y="64" width="856" height="32" fill="#1e3a8a"/>
<text x="32" y="46" font-size="26" font-weight="700" fill="#ffffff">Abhyudaya · अभ्युदय</text>
<text x="32" y="78" font-size="18" fill="#dbeafe">Directorate of Sports, Uttar Pradesh · खेल निदेशालय, उत्तर प्रदेश</text>
<text x="824" y="60" font-size="22" font-weight="600" fill="#ffffff" text-anchor="end">${role.join(' / ')}</text>
<text x="32" y="150" font-size="34" font-weight="700" fill="#0f172a">${esc(c.nameEn)}</text>
${c.nameHi ? `<text x="32" y="192" font-size="28" fill="#0f172a">${esc(c.nameHi)}</text>` : ''}
<text x="32" y="234" font-size="26" font-weight="700" fill="#1e3a8a" letter-spacing="1">${esc(c.humanId)}</text>
${rows.join('\n')}
<a href="${esc(c.qrPayload)}">${qr}</a>
<text x="711" y="412" font-size="15" fill="#475569" text-anchor="middle">Scan journey · सफ़र देखें</text>
<text x="32" y="512" font-size="15" fill="#64748b">If found, return to the centre named above · मिलने पर ऊपर लिखे केंद्र को लौटाएँ</text>
</svg>`;
}
