// Client-side avatar compression: centre-crop to 256x256 JPEG, lowering quality
// until the file is at most 150 KB. The storage bucket enforces the same limit.

export const AVATAR_SIZE_PX = 256;
export const AVATAR_MAX_BYTES = 150 * 1024;
export const AVATAR_MAX_INPUT_BYTES = 15 * 1024 * 1024;
const QUALITY_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4] as const;

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Photo could not be processed.'))),
      'image/jpeg',
      quality,
    );
  });
}

export async function compressAvatar(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose an image file (JPG, PNG or WebP) only.');
  }
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    throw new Error('The image is too large. Choose a photo under 15 MB.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - side) / 2;
    const sy = (bitmap.height - side) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo could not be processed.');

    // White behind transparent PNG areas, since JPEG has no alpha channel.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

    for (const quality of QUALITY_STEPS) {
      const blob = await canvasToJpeg(canvas, quality);
      if (blob.size <= AVATAR_MAX_BYTES) return blob;
    }
  } finally {
    bitmap.close();
  }

  throw new Error('The photo could not be reduced to 150 KB. Choose a smaller or simpler photo.');
}
