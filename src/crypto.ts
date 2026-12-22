// Local cryptography for SealedInvoice: hash commitments + signed
// selective-disclosure receipts. Runs fully in the browser (WebCrypto).
// No server, no fake proofs: a receipt verifies or it doesn't.

const enc = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const unb64 = (s: string) => {
  const t = s.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
};

export async function sha256Hex(text: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Commitment to invoice fields with a random salt: public, reveals nothing. */
export async function commit(fields: Record<string, string>): Promise<{ commitment: string; salt: string }> {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const commitment = await sha256Hex(salt + '|' + JSON.stringify(fields, Object.keys(fields).sort()));
  return { commitment, salt };
}

export async function verifyCommitment(fields: Record<string, string>, salt: string, commitment: string) {
  return (await sha256Hex(salt + '|' + JSON.stringify(fields, Object.keys(fields).sort()))) === commitment;
}

export interface Signer { privateKey: CryptoKey; publicJwk: JsonWebKey }
export async function makeSigner(): Promise<Signer> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { privateKey: kp.privateKey, publicJwk: await crypto.subtle.exportKey('jwk', kp.publicKey) };
}

/** Selective-disclosure packet: only `revealed` fields, signed by the issuer. */
export interface Disclosure {
  v: 1; invoiceId: string; commitment: string; salt: string;
  revealed: Record<string, string>; issuedAt: string;
  publicJwk: JsonWebKey; signature: string;
}
export async function signDisclosure(
  signer: Signer, invoiceId: string, commitment: string, salt: string, revealed: Record<string, string>,
): Promise<Disclosure> {
  const body = { v: 1 as const, invoiceId, commitment, salt, revealed, issuedAt: new Date().toISOString(), publicJwk: signer.publicJwk };
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer.privateKey, enc.encode(JSON.stringify(body)));
  return { ...body, signature: b64(sig) };
}
export async function verifyDisclosure(d: Disclosure): Promise<{ signatureOk: boolean; commitmentOk: boolean }> {
  const { signature, ...body } = d;
  const key = await crypto.subtle.importKey('jwk', d.publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const signatureOk = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, key, unb64(signature), enc.encode(JSON.stringify(body)));
  const commitmentOk = await verifyCommitment(d.revealed, d.salt, d.commitment);
  return { signatureOk, commitmentOk };
}
