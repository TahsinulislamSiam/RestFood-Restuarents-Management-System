import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

export type StoredFile = {
  /** Storage key, safe to keep in the database and to delete by later. */
  key: string;
  /** Public URL the browser can load the file from. */
  url: string;
};

export type SaveInput = {
  buffer: Buffer;
  /** `jpg`, `png` or `webp` — decided by the server from the file bytes, not the name. */
  extension: string;
  /** Logical folder, e.g. `menu` or `branding`. */
  folder: string;
};

/**
 * Everything that touches file bytes goes through this interface, so swapping
 * local disk for S3 / Cloudflare R2 / Supabase Storage later is a new class in
 * this file and one line at the bottom — no route changes.
 */
export interface StorageService {
  save(input: SaveInput): Promise<StoredFile>;
  remove(key: string): Promise<void>;
}

/** Resolves a storage key to an absolute path, refusing to escape the root. */
function resolveInsideRoot(root: string, key: string): string {
  const target = path.resolve(root, key);
  if (!target.startsWith(path.resolve(root) + path.sep)) {
    throw new Error('Refusing to access a path outside the upload directory');
  }
  return target;
}

class LocalStorageService implements StorageService {
  private readonly root = path.resolve(process.cwd(), env.UPLOAD_DIR);

  get rootDir(): string {
    return this.root;
  }

  async save({ buffer, extension, folder }: SaveInput): Promise<StoredFile> {
    const safeFolder = folder.replace(/[^a-z0-9_-]/gi, '') || 'misc';
    // A brand new random name: the client's filename is never used, so an
    // upload cannot overwrite an existing file or pick its own path.
    const filename = `${randomUUID()}.${extension}`;
    const key = path.posix.join(safeFolder, filename);

    const directory = path.join(this.root, safeFolder);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, filename), buffer);

    return {
      key,
      url: `${env.PUBLIC_API_URL.replace(/\/$/, '')}/uploads/${key}`,
    };
  }

  async remove(key: string): Promise<void> {
    try {
      await unlink(resolveInsideRoot(this.root, key));
    } catch {
      // Already gone — deleting is best effort.
    }
  }
}

export const storage: StorageService = new LocalStorageService();

/** Directory served by `app.use('/uploads', express.static(...))`. */
export const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
