import QRCode from 'qrcode';
import { formatDateIST } from '@khel/core';
import type { QrService } from '../registry/qr';
import type { TestStation } from './station';

type Station = Awaited<ReturnType<TestStation['load']>>;

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const METHOD: Record<string, [string, string]> = {
  manual: ['Manual', 'मैनुअल'],
  hand_timed: ['Stopwatch', 'स्टॉपवॉच'],
  electronic: ['Electronic timing', 'इलेक्ट्रॉनिक टाइमिंग'],
  video: ['Video', 'वीडियो'],
};

const CSS = `
@page { size: A4 landscape; margin: 10mm; }
* { box-sizing: border-box; }
body { font-family: 'Noto Sans','Noto Sans Devanagari','Nirmala UI',Mangal,sans-serif; color: #111827; margin: 0; font-size: 11pt; }
section { page-break-after: always; padding: 0 2mm; }
section:last-child { page-break-after: auto; }
header { display: flex; justify-content: space-between; gap: 8mm; border-bottom: 1.5pt solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
h1 { font-size: 15pt; margin: 0; }
h1 span, .hi { font-weight: 400; color: #374151; }
.meta { font-size: 9.5pt; line-height: 1.5; text-align: end; }
.protocol { font-size: 9pt; color: #374151; margin: 0 0 3mm; max-width: 200mm; }
.conditions { display: flex; gap: 6mm; font-size: 9.5pt; margin-bottom: 3mm; }
.conditions b { display: inline-block; min-width: 28mm; border-bottom: 0.75pt solid #6b7280; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 0.75pt solid #6b7280; padding: 1.5mm 2mm; vertical-align: middle; }
th { background: #f3f4f6; font-size: 9pt; text-align: start; }
td.qr { width: 22mm; padding: 1mm; }
td.qr svg { width: 20mm; height: 20mm; display: block; }
td.box { width: 22mm; }
td.status { width: 30mm; font-size: 8pt; color: #6b7280; }
.id { font-size: 8.5pt; color: #4b5563; }
footer { margin-top: 3mm; font-size: 9pt; display: flex; justify-content: space-between; }
@media screen { body { background: #e5e7eb; } section { background: #fff; margin: 8mm auto; padding: 8mm; max-width: 287mm; } }
`;

/**
 * Bilingual paper score sheets for a test day (FR-ASM-08): one page per test, listing the athletes who take
 * it with their ID-card QR (the same signed code, so a scan finds the athlete), attempt boxes and status
 * boxes. Printed from the browser to paper or PDF; the filled sheet's photo is attached to the event.
 */
export async function scoreSheetHtml(station: Station, qr: QrService): Promise<string> {
  const { event } = station;
  const codes = new Map<string, string>();
  for (const p of station.athletes)
    codes.set(
      p.id,
      await QRCode.toString(qr.journeyUrl(p.humanId), { type: 'svg', errorCorrectionLevel: 'M', margin: 4 }),
    );
  const day = formatDateIST(event.heldOn ?? event.scheduledOn);
  const method = event.timingMethod ? METHOD[event.timingMethod] : null;
  const title = event.name ?? [event.squadName, event.institutionName].filter(Boolean).join(' · ');

  const pages = station.tests.map((t) => {
    const takers = station.athletes.filter((p) =>
      station.batteries.some((b) => b.id === p.batteryId && b.tests.includes(t.testCode)),
    );
    if (!takers.length) return '';
    const attempts = Array.from({ length: t.attempts }, (_, i) => i + 1);
    const rows = takers
      .map(
        (p) => `<tr>
  <td class="qr">${codes.get(p.id)}</td>
  <td><div>${esc(p.nameEn)}${p.nameHi ? ` <span class="hi">/ ${esc(p.nameHi)}</span>` : ''}</div>
    <div class="id">${esc(p.humanId)} · ${p.sex} · ${p.age.toFixed(1)}</div></td>
  ${attempts.map(() => '<td class="box"></td>').join('')}
  <td class="status">${p.canRecord ? 'Absent / अनुपस्थित · Injured / घायल' : 'No consent – do not test / सहमति नहीं'}</td>
</tr>`,
      )
      .join('\n');
    return `<section>
<header>
  <div><h1>${esc(t.nameEn)} <span>/ ${esc(t.nameHi)}</span></h1>
  <div>${esc(title)}</div></div>
  <div class="meta">${esc(day)}<br>Unit / इकाई: ${esc(t.unit)} · ${t.direction === 'lower' ? 'Lower is better / कम बेहतर' : 'Higher is better / अधिक बेहतर'}<br>
  ${t.attempts} attempt(s), ${t.scoringRule === 'best' ? 'best counts / सर्वश्रेष्ठ गिना जाएगा' : t.scoringRule === 'mean' ? 'mean counts / औसत गिना जाएगा' : 'last counts / अंतिम गिना जाएगा'}</div>
</header>
<p class="protocol">${esc(t.protocolEn)}<br><span class="hi">${esc(t.protocolHi)}</span></p>
<div class="conditions">
  <div>Surface / सतह: <b>${esc(event.surface ?? '')}</b></div>
  <div>Temperature / तापमान: <b>${event.temperatureC ?? ''}</b> °C</div>
  <div>Timing / समय विधि: <b>${method ? `${method[0]} / ${method[1]}` : ''}</b></div>
</div>
<table>
<thead><tr><th>QR</th><th>Athlete / खिलाड़ी</th>${attempts.map((i) => `<th>Attempt ${i} / प्रयास ${i}</th>`).join('')}<th>Status / स्थिति</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<footer><span>Tester / परीक्षक: ____________________</span><span>Signature / हस्ताक्षर: ____________________</span></footer>
</section>`;
  });

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)} – ${esc(day)}</title><style>${CSS}</style></head>
<body>
${pages.filter(Boolean).join('\n') || '<section><p>No athletes on this test day. / इस परीक्षण दिवस पर कोई खिलाड़ी नहीं।</p></section>'}
</body></html>`;
}
