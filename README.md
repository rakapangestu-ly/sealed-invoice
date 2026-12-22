# 🔒 SealedInvoice — private invoice links on BNB Chain

**Get paid without publishing your salary.**

Freelancers and creators paid in USDT on BNB Chain currently expose their whole
income to anyone who knows their address: every client, every amount, forever,
on a public explorer. SealedInvoice fixes the *workflow*, not just the transfer:

1. **Send a private invoice link** — amount, token, memo, due date, and your
   AnomaPay Pay Address, carried in the URL fragment (never sent to a server).
2. **Get paid shielded via AnomaPay** — the payer validates your Pay Address
   with the real Anoma SDK; on-chain, sender, receiver and amount are not linkable.
3. **Prove income selectively** — a signed selective-disclosure receipt reveals
   only *amount + token + date + invoice id* to an accountant, bank or tax
   office. Counterparty, balance and history stay hidden. Anyone can verify it;
   changing one digit breaks it (there's a tamper-test button in the app).

Built for the **BNB Chain Privacy Hackathon**, **AnomaPay — “Onchain Privacy
Made Easy”** track. The demo persona is Sari, a logo designer in Jakarta owed
250 USDT by a client abroad — but the user is every freelancer whose rate card
is currently a block explorer.

## Try it (60 seconds, no wallet, no funds)

Open the live site (GitHub Pages, see repo description) or run locally below, then:

1. **Generate keyring + Pay Address** — real `@anomaorg/anoma-app-sdk`, in your browser.
2. **Create sealed invoice link** — copy it, or open the payer view.
3. Flip **👁 Public / 💸 Payer / 🧾 Accountant sees** — same payment, three pictures.
4. **Issue signed receipt → Verify → Tamper test** — watch verification fail.

## What is real today

Everything cryptographic on the page runs locally and is covered by tests:

| Piece | Implementation |
|---|---|
| Keyring + Pay Address | `@anomaorg/anoma-app-sdk@2.0.1`: `createUserKeyring()` → `getPayAddressFromKeyring()` (WASM). Keys never leave the browser. |
| Pay Address validation/decoding | `isValidPayAddress()`, `decodePayAddress()` → authority / discovery / encryption public keys + nullifier commitment. |
| Invoice link | JSON → base64url in `#pay=…` fragment. Fragments are not sent to servers, so no backend ever sees the invoice. |
| Selective-disclosure receipt | Salted SHA-256 commitment to the revealed fields + ECDSA P-256 signature (WebCrypto) over the packet. Verify in-app, by pasting a receipt, or from the downloaded JSON. |
| Privacy model | Three-view toggle (public / payer / accountant) rendered from the same invoice object. |
| Backend probe | Live reachability check of `backend.anoma.money` / `indexer.anoma.money`, reported honestly (reachability ≠ access). |

## Honest limitation — read this before judging the transfer step

Submitting the shielded transfer itself is **not live yet**, and the app says so
in the UI instead of faking a “paid ✓”:

- AnomaPay's backend, indexer and Envio endpoints require **credentials issued
  by Heliax**. The official docs
  ([docs.anoma.net/build-simple-app](https://docs.anoma.net/build-simple-app))
  list as a prerequisite: *“Access to Anoma Pay backend, indexer, and Envio
  endpoints (contact Heliax for credentials).”* There is no self-serve signup
  and no published developer email; we have requested credentials through the
  official Anoma Discord route and by email (draft in the project repo).
- The published SDK `2.0.1` exposes the keyring/address/transfer-building layer
  used here; the docs' higher-level clients (`IndexerClient`,
  `TransferBackendClient`) are what the credentialed endpoints unlock.
- **No fake transaction hashes, no mainnet funds, no simulated balances.**
  When credentials arrive, the send path plugs into the already-validated
  Pay Address + invoice parameters: register discovery keys with the indexer,
  mint via Permit2 + forwarder, build parameters, submit to the backend, poll
  status, burn to withdraw — exactly the flow in the official guide.
- Receipts are signed with a locally generated ECDSA key, not yet bound to the
  AnomaPay authority key; binding them (and anchoring the commitment on-chain)
  is roadmap, stated here rather than implied.

## Architecture

Static Vite + TypeScript SPA. No backend, no database, no tracking — which is
also the privacy story: there is no server that *could* leak your invoices.

```
src/main.ts    UI: 3-step flow, payer view (#pay=), three-view toggle,
               receipt issue/verify/tamper/paste, backend probe
src/crypto.ts  commitments + signed disclosure packets (WebCrypto)
test/          node:test — SDK keyring→Pay Address; receipt verify + tamper
.github/workflows/deploy.yml   test → build → GitHub Pages on every push
```

Privacy model, in one table:

| | Public | Payer | Accountant (with receipt) |
|---|---|---|---|
| Amount | hidden | ✅ sees | ✅ proven |
| Counterparty | hidden | knows themselves | ❌ not revealed |
| Balance / other income | hidden | hidden | ❌ not revealed |
| Invoice memo | hidden | ✅ sees | ❌ not revealed |

## Run / test / build

```bash
npm install
npm run dev     # local dev server
npm test        # SDK + receipt tests (node:test)
npm run build   # static dist/ — any static host; GitHub Pages via Actions
```

Requires Node.js 22+. Vite note: `@anomaorg/arm-bindings` locates its WASM
binary relative to `import.meta.url`, so `vite.config.ts` excludes it from dev
pre-bundling; `base: './'` makes the build work under a GitHub Pages subpath.

## Roadmap

1. Heliax credentials → live shielded send/receive on BSC (USDT/USDC).
2. Passkey-derived keyring persistence (WebAuthn PRF, per official guide) +
   encrypted local receipt vault.
3. Bind receipt signatures to the AnomaPay authority key; optional on-chain
   commitment anchoring.
4. QR codes for invoice links, recurring invoices, multi-currency memos
   (IDR display for Indonesian freelancers), accountant share-links with expiry.

## License

MIT. BNB Chain Privacy Hackathon · AnomaPay track · deadline 15 Jan 2027.
