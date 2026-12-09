import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
import { AppError, UnauthorizedError } from '../../lib/errors';

const keysetSchema = z.object({
  key: z.array(
    z.object({
      keyId: z.number().int(),
      status: z.string(),
      outputPrefixType: z.string(),
      keyData: z.object({ typeUrl: z.string(), value: z.string() }),
    }),
  ),
});
const keysetUrl = 'https://www.gstatic.com/googlehealthapi/webhooks/webhooks_public_keyset.json';

/** EcdsaPublicKey carries big-endian P-256 coordinates in protobuf fields 3 and 4. */
function coordinates(data: Buffer) {
  let pos = 0;
  function uint() {
    let value = 0;
    for (let shift = 0; pos < data.length && shift <= 28; shift += 7) {
      const b = data[pos++]!;
      value += (b & 127) * 2 ** shift;
      if (b < 128) return value;
    }
    throw new Error('Invalid keyset');
  }
  const coords = new Map<number, string>();
  while (pos < data.length) {
    const tag = uint();
    if (tag % 8 === 0) {
      uint();
      continue;
    }
    if (tag % 8 !== 2) throw new Error('Invalid key field');
    const size = uint(),
      end = pos + size;
    if (end > data.length) throw new Error('Invalid key length');
    const field = Math.floor(tag / 8);
    if (field === 3 || field === 4) {
      let bytes = data.subarray(pos, end);
      if (bytes.length === 33 && bytes[0] === 0) bytes = bytes.subarray(1);
      if (bytes.length < 1 || bytes.length > 32) throw new Error('Invalid coordinate');
      coords.set(field, Buffer.concat([Buffer.alloc(32 - bytes.length), bytes]).toString('base64url'));
    }
    pos = end;
  }
  const x = coords.get(3),
    y = coords.get(4);
  if (!x || !y) throw new Error('Invalid signing key');
  return { kty: 'EC', crv: 'P-256', x, y };
}
export function signatureVerifier(transport = fetch) {
  let cache: { until: number; keys: z.infer<typeof keysetSchema> } | undefined;
  return async (bytes: Buffer, header: unknown) => {
    if (typeof header !== 'string' || header.length > 256) throw new UnauthorizedError();
    const sig = Buffer.from(header, 'base64');
    if (sig.length < 6 || sig[0] !== 1) throw new UnauthorizedError();
    if (!cache || Date.now() >= cache.until) {
      const reply = await transport(keysetUrl, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!reply.ok) throw new AppError(503, 'tracker-keys', 'Provider signing keys unavailable');
      cache = { keys: keysetSchema.parse(await reply.json()), until: Date.now() + 300000 };
    }
    const key = cache.keys.key.find(
      (k) =>
        k.keyId === sig.readUInt32BE(1) &&
        k.status === 'ENABLED' &&
        k.outputPrefixType === 'TINK' &&
        k.keyData.typeUrl === 'type.googleapis.com/google.crypto.tink.EcdsaPublicKey',
    );
    if (
      !key ||
      !verify(
        'sha256',
        bytes,
        createPublicKey({ key: coordinates(Buffer.from(key.keyData.value, 'base64')), format: 'jwk' }),
        sig.subarray(5),
      )
    )
      throw new UnauthorizedError();
  };
}
