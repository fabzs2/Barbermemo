import { cmyk, PageSizes, PDFDocument, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';

const site = 'https://www.barbermemo.com.br';
const mm = value => value * 72 / 25.4;
const ink = cmyk(0, 0, 0, 1);
const dark = cmyk(0.40, 0.20, 0.43, 0.87);
const copper = cmyk(0.13, 0.32, 0.58, 0.05);
const cream = cmyk(0.03, 0.05, 0.13, 0);
const paper = cmyk(0.01, 0.02, 0.05, 0);
const white = cmyk(0, 0, 0, 0);

export function queuePosterUrl(barberId) {
  return `${site}/agendar/${encodeURIComponent(barberId)}`;
}

export function queuePosterFilename(barberId, barberName) {
  const name = barberName?.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55);
  return `cartaz-fila-${name || 'barbeiro'}-${barberId.slice(0, 8)}.pdf`;
}

export async function createQueuePoster(barberId) {
  const sample = !barberId;
  const qr = QRCode.create(sample ? site : queuePosterUrl(barberId), { errorCorrectionLevel: 'M' }).modules;
  const pdf = await PDFDocument.create();
  pdf.setTitle(sample ? 'BarberMemo - modelo de cartaz da fila' : 'BarberMemo - cartaz da fila');
  pdf.setCreator('BarberMemo');
  const page = pdf.addPage(PageSizes.A4);
  const { width, height } = page.getSize();
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const margin = mm(10);

  const center = (value, y, size, font, color) => {
    page.drawText(value, { x: (width - font.widthOfTextAtSize(value, size)) / 2, y: mm(y), size, font, color });
  };

  page.drawRectangle({ x: margin, y: margin, width: width - 2 * margin, height: height - 2 * margin, color: paper });
  page.drawRectangle({ x: margin, y: mm(200), width: width - 2 * margin, height: height - margin - mm(200), color: dark });
  page.drawRectangle({ x: margin, y: mm(199), width: width - 2 * margin, height: mm(1), color: copper });
  center('BarberMemo', 265, 22, bold, copper);
  center('Entre na fila', 231, 60, serif, cream);
  center('Aponte a câmera do celular para o QR Code.', 215, 15, sans, white);

  const quietZone = 4;
  const qrBoxSize = mm(96);
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = mm(84);
  const moduleSize = qrBoxSize / (qr.size + 2 * quietZone);
  page.drawRectangle({ x: qrBoxX, y: qrBoxY, width: qrBoxSize, height: qrBoxSize, color: white, borderColor: copper, borderWidth: 0.8 });
  for (let row = 0; row < qr.size; row++) {
    for (let column = 0; column < qr.size; column++) {
      if (!qr.get(row, column)) continue;
      page.drawRectangle({
        x: qrBoxX + (quietZone + column) * moduleSize,
        y: qrBoxY + (quietZone + qr.size - 1 - row) * moduleSize,
        width: moduleSize, height: moduleSize, color: ink
      });
    }
  }

  center('Acompanhe a sua vez', 64, 23, bold, ink);
  center('Informe seu nome e telefone para entrar na fila.', 54, 15, sans, ink);
  page.drawLine({ start: { x: mm(32), y: mm(36) }, end: { x: width - mm(32), y: mm(36) }, thickness: 0.8, color: copper });
  center(sample ? 'MODELO • QR DEMONSTRATIVO' : 'barbermemo.com.br', 24, 11, bold, dark);

  return pdf.save();
}

export async function downloadQueuePoster(barberId, barberName) {
  const bytes = await createQueuePoster(barberId);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = queuePosterFilename(barberId, barberName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
