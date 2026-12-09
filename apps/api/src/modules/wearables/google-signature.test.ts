import { generateKeyPairSync, sign } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { signatureVerifier } from './google-signature';
it('verifies the original bytes against a cached enabled Google Tink key', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const x = Buffer.from(jwk.x!, 'base64url'),
    y = Buffer.from(jwk.y!, 'base64url');
  const key = Buffer.concat([Buffer.from([26, x.length]), x, Buffer.from([34, y.length]), y]);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      key: [
        {
          keyId: 12,
          status: 'ENABLED',
          outputPrefixType: 'TINK',
          keyData: {
            typeUrl: 'type.googleapis.com/google.crypto.tink.EcdsaPublicKey',
            value: key.toString('base64'),
          },
        },
      ],
    }),
  );
  const check = signatureVerifier(fetcher),
    body = Buffer.from('[{"data":{}}]');
  const sig = Buffer.concat([Buffer.from([1, 0, 0, 0, 12]), sign('sha256', body, privateKey)]).toString(
    'base64',
  );
  await check(body, sig);
  await expect(check(Buffer.concat([body, Buffer.from(' ')]), sig)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
