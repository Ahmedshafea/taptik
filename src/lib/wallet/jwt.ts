import { createSign, createVerify } from 'node:crypto';

/** RS256 JWTs signed with the service account key, using node:crypto only. */
function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function signJwtRs256(claims: Record<string, unknown>, privateKeyPem: string): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify(claims));
  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKeyPem);
  return `${signingInput}.${base64Url(signature)}`;
}

/** Used by the tests (and by nothing else) to prove a token really verifies. */
export function verifyJwtRs256(token: string, publicKeyPem: string): boolean {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) return false;
  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${header}.${payload}`);
  verifier.end();
  return verifier.verify(publicKeyPem, Buffer.from(signature.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
}

export function decodeJwt(token: string): { header: Record<string, unknown>; payload: Record<string, unknown> } | null {
  const [header, payload] = token.split('.');
  if (!header || !payload) return null;
  try {
    const decode = (part: string) => JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return { header: decode(header), payload: decode(payload) };
  } catch {
    return null;
  }
}
