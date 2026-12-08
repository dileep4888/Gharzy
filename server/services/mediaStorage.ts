import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db/client.ts';

export type SupportedImageExt = 'jpeg' | 'png' | 'webp';

const MIME_BY_EXT: Record<SupportedImageExt, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function getProjectImagesDir(): string {
  const dir = path.resolve(process.cwd(), 'src/assets/images');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function isValidMediaFilename(filename: string): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(filename) && !filename.includes('..');
}

export async function saveProductImageBuffer(
  buffer: Buffer,
  ext: SupportedImageExt,
  prefix: 'imp' | 'upload' = 'imp'
): Promise<string> {
  const imagesDir = getProjectImagesDir();
  const filename = `${prefix}-${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(imagesDir, filename);
  if (!targetPath.startsWith(imagesDir + path.sep)) {
    throw new Error('Invalid target image path.');
  }

  // Write directly to /src/assets/images so Vite build copies it to dist/src/assets/images
  // and workspace snapshots preserve it permanently.
  fs.writeFileSync(targetPath, buffer);

  // Also persist binary in database stored_media so live Cloud Run restarts re-hydrate seamlessly.
  const mimeType = MIME_BY_EXT[ext];
  try {
    await db.execute(
      `INSERT INTO stored_media (filename, mime_type, data)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE mime_type = VALUES(mime_type), data = VALUES(data)`.replace(
        /\s+/g,
        ' '
      ),
      [filename, mimeType, buffer]
    );
  } catch {
    // SQLite fallback syntax (INSERT OR REPLACE) if MySQL ON DUPLICATE KEY syntax fails on SQLite
    try {
      await db.execute(
        'INSERT OR REPLACE INTO stored_media (filename, mime_type, data) VALUES (?, ?, ?)',
        [filename, mimeType, buffer]
      );
    } catch (dbErr) {
      console.warn('[Gharzy Media] Could not mirror image to stored_media table:', dbErr);
    }
  }

  return `/src/assets/images/${filename}`;
}

export async function readMediaFromDbAndRehydrate(
  filename: string
): Promise<{ mimeType: string; buffer: Buffer } | null> {
  if (!isValidMediaFilename(filename)) {
    return null;
  }

  try {
    const row = await db.queryOne<{ mime_type: string; data: Buffer | Uint8Array }>(
      'SELECT mime_type, data FROM stored_media WHERE filename = ?',
      [filename]
    );
    if (!row || !row.data) {
      return null;
    }
    const buffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);

    // Re-hydrate local /src/assets/images file for fast subsequent static serving
    try {
      const imagesDir = getProjectImagesDir();
      const targetPath = path.resolve(imagesDir, filename);
      if (targetPath.startsWith(imagesDir + path.sep) && !fs.existsSync(targetPath)) {
        fs.writeFileSync(targetPath, buffer);
      }
    } catch {
      // Ignore disk write error on read-only containers
    }

    return {
      mimeType: row.mime_type || 'image/jpeg',
      buffer,
    };
  } catch {
    return null;
  }
}

export async function deleteUnusedProductMedia(urls: string[]): Promise<void> {
  const imagesDir = getProjectImagesDir();
  for (const rawUrl of urls) {
    if (!rawUrl.startsWith('/src/assets/images/')) continue;
    const filename = path.basename(rawUrl);
    if (!filename.startsWith('imp-') && !filename.startsWith('upload-')) continue;
    if (!isValidMediaFilename(filename)) continue;

    try {
      const refRow = await db.queryOne<{ cnt: number }>(
        'SELECT COUNT(*) as cnt FROM product_images WHERE url = ?',
        [rawUrl]
      );
      if (Number(refRow?.cnt || 0) > 0) continue;

      await db.execute('DELETE FROM stored_media WHERE filename = ?', [filename]).catch(() => {});
      const diskPath = path.resolve(imagesDir, filename);
      if (diskPath.startsWith(imagesDir + path.sep) && fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
