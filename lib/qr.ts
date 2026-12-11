/**
 * QR image for a link, as the report has always drawn it (qrserver.com,
 * black on white, no margin). One place, so the report's milestone cards,
 * the school recommendation and the school portal's parent link agree.
 */
export function qrImageUrl(data: string, size = 160): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(data)}&color=000000&bgcolor=FFFFFF&margin=0`;
}
