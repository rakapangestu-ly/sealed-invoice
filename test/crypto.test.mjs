import { test } from 'node:test'; import assert from 'node:assert';
// crypto.ts is TS; test the same algorithms via WebCrypto directly is in build smoke.
// Here: SDK spike assertions.
import { createUserKeyring, getPayAddressFromKeyring, isValidPayAddress, decodePayAddress } from '@anomaorg/anoma-app-sdk';
test('SDK keyring -> valid Pay Address', async () => {
  const addr = getPayAddressFromKeyring(await createUserKeyring());
  assert.equal(isValidPayAddress(addr), true);
  assert.equal(isValidPayAddress(addr.slice(0, -2) + 'xx'), false);
  assert.ok(decodePayAddress(addr).authorityPublicKey);
});

import { commit, verifyCommitment, makeSigner, signDisclosure, verifyDisclosure } from '../src/crypto.ts';
test('selective-disclosure receipt verifies, tamper fails', async () => {
  const revealed = { amount: '250', token: 'USDT', date: '2027-01-10' };
  const { commitment, salt } = await commit(revealed);
  assert.equal(await verifyCommitment(revealed, salt, commitment), true);
  assert.equal(await verifyCommitment({ ...revealed, amount: '2500' }, salt, commitment), false);
  const d = await signDisclosure(await makeSigner(), 'INV-TEST', commitment, salt, revealed);
  assert.deepEqual(await verifyDisclosure(d), { signatureOk: true, commitmentOk: true });
  const t = await verifyDisclosure({ ...d, revealed: { ...revealed, amount: '2500' } });
  assert.equal(t.commitmentOk, false);
});
