import qrcode from 'qrcode-generator';

/** A QR code as an inline SVG string (for the authenticator app setup). */
export function qrSvg(text: string, cellSize = 4): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin: 2, scalable: true });
}
