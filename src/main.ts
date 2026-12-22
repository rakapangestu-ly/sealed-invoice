import './style.css';
import { createUserKeyring, getPayAddressFromKeyring, isValidPayAddress, decodePayAddress } from '@anomaorg/anoma-app-sdk';
import { commit, makeSigner, signDisclosure, verifyDisclosure, b64, unb64, type Disclosure } from './crypto';

interface Invoice { id: string; payAddress: string; amount: string; token: string; memo: string; due: string; createdAt: string; issuer?: string }
const $ = (s: string) => document.querySelector(s);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const short = (s: string, n = 28) => (s.length > n ? s.slice(0, n) + '…' : s);
let view: 'public' | 'payer' | 'accountant' = 'public';
let invoice: Invoice | null = null;
let disclosure: Disclosure | null = null;
let payAddress = '';
let probe = '';
let busy = false;

const linkFor = (inv: Invoice) => `${location.origin}${location.pathname}#pay=${b64(new TextEncoder().encode(JSON.stringify(inv)))}`;
function incoming(): Invoice | null {
  const h = location.hash.slice(1);
  if (!h.startsWith('pay=')) return null;
  try { const v = JSON.parse(new TextDecoder().decode(unb64(h.slice(4)))); return v && v.payAddress ? v : null; } catch { return null; }
}
async function copy(text: string, btn?: Element | null) {
  try { await navigator.clipboard.writeText(text); if (btn) { const o = btn.textContent; btn.textContent = '✓ Copied'; setTimeout(() => (btn.textContent = o), 1400); } }
  catch { prompt('Copy manually:', text); }
}

function views(inv: Invoice | null) {
  if (!inv) return `<p class="muted">Create an invoice in step 2 — then flip between these three views. Same payment, three very different pictures.</p>`;
  const rows: Record<typeof view, [string, string][]> = {
    public: [['On-chain', 'A shielded AnomaPay transfer. Sender, receiver and amount are not linkable.'], ['Invoice link', 'Never public — only whoever you send it to'], ['Your income / balance', 'Hidden'], ['Your client list', 'Hidden']],
    payer: [['Amount due', `${inv.amount} ${inv.token}`], ['Memo', inv.memo || '—'], ['Due', inv.due || '—'], ['Pay to', `AnomaPay Pay Address ${short(inv.payAddress, 22)}`], ['Receiver balance & history', 'Hidden from you']],
    accountant: disclosure
      ? [['Amount', `${disclosure.revealed.amount} ${disclosure.revealed.token}`], ['Date', disclosure.revealed.date], ['Invoice', disclosure.invoiceId], ['Counterparty', 'Not revealed'], ['Balance / other income', 'Not revealed'], ['Proof', 'Signed receipt — verify it in step 3']]
      : [['Receipt', 'Not issued yet — issue one in step 3'], ['Counterparty', 'Will stay hidden'], ['Balance / history', 'Will stay hidden']],
  };
  const labels = { public: '👁 Public', payer: '💸 Payer', accountant: '🧾 Accountant' } as const;
  return `<div class="views" role="tablist">${(['public', 'payer', 'accountant'] as const).map((v) =>
    `<button data-view="${v}" class="${view === v ? 'on' : ''}">${labels[v]} sees</button>`).join('')}</div>
  <table>${rows[view].map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table>`;
}

function render(msg = '') {
  const inc = incoming();
  const step = disclosure ? 3 : invoice ? 2 : payAddress ? 1 : 0;
  $('#app')!.innerHTML = `
  <header>
    <div class="badge">BNB Chain Privacy Hackathon · AnomaPay track</div>
    <h1>🔒 SealedInvoice</h1>
    <p class="lede">Your client pays you in USDT. Today, that means <b>the whole internet can see your salary</b> —
    anyone with your address sees every payment, forever.</p>
    <p>SealedInvoice fixes the workflow, not just the transfer: send a <b>private invoice link</b>, get paid
    <b>shielded via AnomaPay</b>, and keep a <b>selective-disclosure receipt</b> you can show an accountant —
    amount and date proven, counterparty, balance and history still hidden.</p>
    <div class="persona"><b>Demo persona — Sari, logo designer in Jakarta.</b> A client abroad owes her 250 USDT.
    She does not want her other clients, her landlord, or strangers pricing her income off a block explorer.
    Walk her three steps below; everything cryptographic on this page is real and runs in your browser.</div>
    <ol class="steps">${['Your Pay Address', 'Sealed invoice link', 'Disclosure receipt'].map((s, i) =>
      `<li class="${step > i ? 'done' : step === i ? 'now' : ''}">${step > i ? '✓' : i + 1} · ${s}</li>`).join('')}</ol>
  </header>
  ${msg ? `<p class="msg" role="status">${esc(msg)}</p>` : ''}
  ${inc ? `<section class="pay"><h2>💸 Pay invoice ${esc(inc.id)}${inc.issuer ? ` — from ${esc(inc.issuer)}` : ''}</h2>
    <p class="big">${esc(inc.amount)} ${esc(inc.token)}</p><p>${esc(inc.memo)}${inc.due ? ` · due ${esc(inc.due)}` : ''}</p>
    <p>Pay Address valid (checked with the real Anoma SDK): <b class="${isValidPayAddress(inc.payAddress) ? 'ok' : 'bad'}">${isValidPayAddress(inc.payAddress) ? '✓ valid' : '✗ invalid — do not pay'}</b></p>
    <code>${esc(inc.payAddress)}</code>
    <button id="copyaddr">Copy Pay Address</button>
    <p class="note"><b>Honest status:</b> shielded transfer submission needs Heliax-issued backend/indexer credentials
    (AnomaPay docs: “contact Heliax for credentials”). This build validates the Pay Address with the real SDK and
    prepares the transfer parameters — it does not fake a transaction hash. See “Backend status” below.</p></section>` : ''}
  <section><h2>1 · Your AnomaPay Pay Address</h2>
    <p class="muted">Generated locally by <code class="inline">@anomaorg/anoma-app-sdk</code> — authority, discovery and
    encryption keys plus a nullifier commitment, packed into one shareable address. Keys never leave this browser.</p>
    ${payAddress ? `<code>${esc(payAddress)}</code>
      <p><span class="pill ok">✓ isValidPayAddress</span> <span class="pill">decoded keys: ${Object.keys(decodePayAddress(payAddress)).join(' · ')}</span></p>
      <button id="copyaddr2">Copy Pay Address</button> <button id="regen" class="ghost">Generate a fresh one</button>`
      : `<button id="gen" ${busy ? 'disabled' : ''}>${busy ? 'Creating keyring…' : 'Generate keyring + Pay Address (real SDK)'}</button>`}
  </section>
  <section><h2>2 · Create a sealed invoice link</h2>
    <div class="grid">
      <label>Your name / studio<input id="issuer" value="Sari — logo designer, Jakarta"></label>
      <label>Amount<input id="amount" type="number" min="0" step="any" value="250"></label>
      <label>Token<select id="token"><option>USDT</option><option>USDC</option></select></label>
      <label>Due date<input id="due" type="date"></label>
      <label class="wide">Memo<input id="memo" value="Logo design — final delivery"></label>
    </div>
    <button id="create" ${payAddress ? '' : 'disabled'}>Create sealed invoice link</button>
    ${payAddress ? '' : '<span class="muted">← finish step 1 first</span>'}
    ${invoice ? `<p><b>${esc(invoice.id)}</b> · ${esc(invoice.amount)} ${esc(invoice.token)} — share this link with your payer:</p>
      <code>${esc(linkFor(invoice))}</code>
      <button id="copylink">Copy invoice link</button> <a class="btn ghost" href="${esc(linkFor(invoice))}">Open payer view ↗</a>
      <p class="muted">The link carries the invoice in its fragment (<code class="inline">#pay=…</code>). Fragments are never sent to a server.</p>` : ''}
  </section>
  <section><h2>Who sees what?</h2>${views(invoice ?? inc)}</section>
  <section><h2>3 · Selective-disclosure receipt</h2>
    <p>Prove <b>amount + token + date</b> to an accountant, a bank, or a tax office — without revealing who paid you
    or what else you earn. The receipt is a salted SHA-256 commitment to the revealed fields, signed locally
    (ECDSA P-256, WebCrypto). Anyone can verify it; changing one digit breaks it. Try:</p>
    <button id="receipt" ${invoice ? '' : 'disabled'}>Issue signed receipt</button>
    ${invoice ? '' : '<span class="muted">← create an invoice first</span>'}
    ${disclosure ? `<code>${esc(JSON.stringify(disclosure, null, 1))}</code>
      <button id="verify">Verify receipt</button>
      <button id="tamper" class="ghost">Tamper test: change amount, re-verify</button>
      <button id="copyreceipt" class="ghost">Copy receipt JSON</button>
      <button id="dlreceipt" class="ghost">Download .json</button>
      <p id="vout" role="status"></p>` : ''}
    <details><summary>Verify a receipt someone sent you</summary>
      <textarea id="paste" rows="5" placeholder='Paste receipt JSON here…'></textarea>
      <button id="verifypaste">Verify pasted receipt</button><p id="pout" role="status"></p></details>
  </section>
  <section><h2>Backend status — the honest part</h2>
    <p>Everything above is real and local. The one piece that is <b>not</b> live yet is submitting the shielded
    transfer itself: AnomaPay's backend, indexer and Envio endpoints require credentials issued by Heliax.
    We have requested them; until they arrive this app prepares and validates everything up to submission and
    says so, instead of showing a fake “paid ✓”.</p>
    <button id="probe" class="ghost">Probe backend / indexer reachability</button>
    ${probe ? `<p class="muted">${esc(probe)}</p>` : ''}
  </section>
  <footer>SealedInvoice · BNB Chain Privacy Hackathon, AnomaPay “Onchain Privacy Made Easy” track ·
  No mainnet funds, no fake transactions, no server. Built with the real
  <code class="inline">@anomaorg/anoma-app-sdk</code> in your browser.</footer>`;

  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { view = (b as HTMLElement).dataset.view as typeof view; render(); }));
  const gen = async () => { busy = true; render(); try { payAddress = getPayAddressFromKeyring(await createUserKeyring()); render('Keyring created locally. Your keys never leave this browser — now make Sari’s invoice.'); } catch (e) { render('SDK error: ' + (e as Error).message); } finally { busy = false; } };
  $('#gen')?.addEventListener('click', gen);
  $('#regen')?.addEventListener('click', () => { invoice = null; disclosure = null; gen(); });
  $('#copyaddr')?.addEventListener('click', (e) => inc && copy(inc.payAddress, e.currentTarget as Element));
  $('#copyaddr2')?.addEventListener('click', (e) => copy(payAddress, e.currentTarget as Element));
  $('#create')?.addEventListener('click', () => {
    const amount = ($('#amount') as HTMLInputElement).value.trim();
    if (!amount || Number(amount) <= 0) return render('Enter an amount above zero.');
    invoice = { id: 'INV-' + Math.random().toString(36).slice(2, 8).toUpperCase(), payAddress, amount,
      token: ($('#token') as HTMLSelectElement).value, memo: ($('#memo') as HTMLInputElement).value,
      due: ($('#due') as HTMLInputElement).value, issuer: ($('#issuer') as HTMLInputElement).value,
      createdAt: new Date().toISOString() };
    disclosure = null; view = 'public';
    render('Invoice link created. Start with the Public view — that is the whole point.');
  });
  $('#copylink')?.addEventListener('click', (e) => invoice && copy(linkFor(invoice), e.currentTarget as Element));
  $('#receipt')?.addEventListener('click', async () => {
    if (!invoice) return;
    const revealed = { amount: invoice.amount, token: invoice.token, date: invoice.createdAt.slice(0, 10) };
    const { commitment, salt } = await commit(revealed);
    disclosure = await signDisclosure(await makeSigner(), invoice.id, commitment, salt, revealed);
    view = 'accountant'; render('Receipt issued — only amount, token and date are revealed. Now verify it, then try the tamper test.');
  });
  const showVerify = async (d: Disclosure, out: string, label: string) => {
    const r = await verifyDisclosure(d);
    const el = $(out); if (el) el.innerHTML = `${label}: signature <b class="${r.signatureOk ? 'ok' : 'bad'}">${r.signatureOk ? '✓ valid' : '✗ invalid'}</b> · commitment <b class="${r.commitmentOk ? 'ok' : 'bad'}">${r.commitmentOk ? '✓ matches revealed fields' : '✗ does not match'}</b>`;
  };
  $('#verify')?.addEventListener('click', () => disclosure && showVerify(disclosure, '#vout', 'Receipt'));
  $('#tamper')?.addEventListener('click', () => disclosure && showVerify(
    { ...disclosure, revealed: { ...disclosure.revealed, amount: String(Number(disclosure.revealed.amount) * 10) } }, '#vout', 'Tampered receipt (amount ×10)'));
  $('#copyreceipt')?.addEventListener('click', (e) => disclosure && copy(JSON.stringify(disclosure), e.currentTarget as Element));
  $('#dlreceipt')?.addEventListener('click', () => {
    if (!disclosure) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(disclosure, null, 2)], { type: 'application/json' }));
    a.download = `sealedinvoice-${disclosure.invoiceId}-receipt.json`; a.click(); URL.revokeObjectURL(a.href);
  });
  $('#verifypaste')?.addEventListener('click', async () => {
    try { await showVerify(JSON.parse(($('#paste') as HTMLTextAreaElement).value), '#pout', 'Pasted receipt'); }
    catch { const el = $('#pout'); if (el) el.textContent = 'That is not valid receipt JSON.'; }
  });
  $('#probe')?.addEventListener('click', async () => {
    probe = 'Probing…'; render();
    const check = async (url: string) => {
      try { await fetch(url, { mode: 'no-cors', signal: AbortSignal.timeout(6000) }); return 'reachable at network level (opaque response — credentials still required for API access)'; }
      catch { return 'not reachable from this browser right now'; }
    };
    probe = `backend.anoma.money: ${await check('https://backend.anoma.money')} · indexer.anoma.money: ${await check('https://indexer.anoma.money')}. Reachability ≠ access: Heliax-issued credentials are still the gate for submitting transfers.`;
    render();
  });
}
addEventListener('hashchange', () => render());
render();
