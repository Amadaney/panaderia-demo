// Prepara la foto en el celular del dueño antes de guardarla: la achica y la pasa a WebP.
// Así puede subirla tal como sale de la cámara. Se reutilizó la idea del panel de Coyote Bohemio.

export class PhotoError extends Error {}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));

/** ¿El fondo es transparente? Mira las cuatro esquinas. */
function isCutout(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
  return corners.filter(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3] < 20).length >= 3;
}

export async function preparePhoto(file: File, max = 1100): Promise<{ blob: Blob; cutout: boolean }> {
  if (file.size > 40 * 1024 * 1024) throw new PhotoError('La foto pesa demasiado. Usa una de menos de 40 MB.');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError('No pudimos abrir esa foto. Prueba con una JPG, PNG o WebP.');
  }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const cutout = isCutout(ctx, c.width, c.height);
  let blob = await toBlob(c, 'image/webp', 0.82);
  // Safari viejo no crea WebP: PNG si hay transparencia, si no JPEG.
  if (blob?.type !== 'image/webp') blob = await toBlob(c, cutout ? 'image/png' : 'image/jpeg', 0.82);
  if (!blob) throw new PhotoError('No pudimos preparar la foto. Prueba con otra.');
  return { blob, cutout };
}
