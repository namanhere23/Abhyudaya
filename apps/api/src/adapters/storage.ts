import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

/**
 * Where uploaded files (result evidence, score-sheet photos) are kept. Keys are made by the server, never by
 * the client. Production can swap in object storage behind the same interface.
 */
export interface FileStorage {
  readonly name: string;
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  /** Removes the bytes (retention and consent purges); a missing key is not an error. */
  delete(key: string): Promise<void>;
}

/** Tests and development without FILE_STORAGE_DIR: files live as long as the process. */
export class MemoryFileStorage implements FileStorage {
  readonly name = 'memory';
  private readonly files = new Map<string, Uint8Array>();
  async put(key: string, bytes: Uint8Array) {
    this.files.set(key, bytes);
  }
  async get(key: string) {
    return this.files.get(key) ?? null;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}

/** Files under a directory on the server's disk (FILE_STORAGE_DIR). */
export class DiskFileStorage implements FileStorage {
  readonly name = 'disk';
  private readonly root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }
  private pathOf(key: string) {
    const path = resolve(join(this.root, key));
    if (!path.startsWith(this.root + sep)) throw new Error('Storage key leaves the storage directory');
    return path;
  }
  async put(key: string, bytes: Uint8Array) {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  async get(key: string) {
    try {
      return new Uint8Array(await readFile(this.pathOf(key)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
  async delete(key: string) {
    await rm(this.pathOf(key), { force: true });
  }
}
