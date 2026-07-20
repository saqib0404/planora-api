import QRCode from 'qrcode';

import { env } from '../../config/env.js';

export async function createTicketQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    type: 'image/png',
    width: env.TICKET_QR_WIDTH,

    margin: 2,

    errorCorrectionLevel: 'M',
  });
}
