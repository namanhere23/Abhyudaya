import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { EVIDENCE_MAX_BYTES, uuidv7 } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { FileStorage } from '../adapters/storage';
import { NotFoundError, ValidationError } from './errors';

/** Request body limit for base64 uploads: the largest file plus base64 overhead. */
export const UPLOAD_BODY_LIMIT = 6 * 1024 * 1024;

export interface Upload {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

/**
 * Keeps an uploaded file (evidence photo, score sheet, result sheet) and records it in `files`. The storage
 * key is made here, never by the client. Returns the file id and the bytes for callers that read them.
 */
export async function storeUpload(
  storage: FileStorage,
  userId: string,
  kind: string,
  upload: Upload,
  tx: DbOrTx,
  maxBytes: number = EVIDENCE_MAX_BYTES,
): Promise<{ id: string; bytes: Uint8Array }> {
  const bytes = Buffer.from(upload.dataBase64, 'base64');
  if (!bytes.length || bytes.length > maxBytes)
    throw new ValidationError(`Files up to ${maxBytes / 1024 / 1024} MB can be attached`, [
      { path: 'dataBase64', message: 'Too large' },
    ]);
  const id = uuidv7();
  const key = `${kind}/${new Date().toISOString().slice(0, 7)}/${id}`;
  await storage.put(key, bytes);
  await tx.insert(s.files).values({
    id,
    kind,
    fileName: upload.fileName,
    mimeType: upload.mimeType,
    sizeBytes: bytes.length,
    storageKey: key,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    uploadedBy: userId,
  });
  return { id, bytes };
}

/** Keeps a file the server made (a report, an export) and records it in `files`. */
export async function storeGenerated(
  storage: FileStorage,
  userId: string | null,
  kind: string,
  file: { fileName: string; mimeType: string; bytes: Uint8Array },
  tx: DbOrTx,
): Promise<string> {
  const id = uuidv7();
  const key = `${kind}/${new Date().toISOString().slice(0, 7)}/${id}`;
  await storage.put(key, file.bytes);
  await tx.insert(s.files).values({
    id,
    kind,
    fileName: file.fileName,
    mimeType: file.mimeType,
    sizeBytes: file.bytes.length,
    storageKey: key,
    sha256: createHash('sha256').update(file.bytes).digest('hex'),
    uploadedBy: userId,
  });
  return id;
}

/** A stored file's bytes and type; 404 when the record or the bytes are gone. */
export async function readStoredFile(storage: FileStorage, fileId: string, ex: DbOrTx) {
  const [file] = await ex.select().from(s.files).where(eq(s.files.id, fileId));
  if (!file) throw new NotFoundError('File');
  const bytes = await storage.get(file.storageKey);
  if (!bytes) throw new NotFoundError('File');
  return { bytes, mimeType: file.mimeType, fileName: file.fileName };
}
