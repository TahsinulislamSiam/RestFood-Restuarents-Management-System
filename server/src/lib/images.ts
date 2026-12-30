/**
 * Content-based image sniffing.
 *
 * The browser-supplied file name and Content-Type are attacker-controlled, so the
 * real format is decided from the first bytes of the file. Only JPG, PNG and
 * WebP are accepted; SVG is rejected on purpose (it can carry scripts).
 */
export type DetectedImage = {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function detectImage(buffer: Buffer): DetectedImage | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { mime: 'image/png', extension: 'png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', extension: 'webp' };
  }

  return null;
}

/** True when the buffer looks like text (SVG, HTML, PHP…) rather than a bitmap. */
export function looksLikeText(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  return head.startsWith('<') || head.startsWith('<?xml');
}
