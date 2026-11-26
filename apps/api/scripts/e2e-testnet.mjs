// End-to-end check of the whole flow against a running API and Stellar TESTNET.
// Two throwaway accounts live only in memory; their secret keys are never printed or saved.
// It registers two clearly labelled test companies in the configured database.
//
//   API_URL=http://127.0.0.1:8787 PRONTO_CONTRACT_ID=C... node scripts/e2e-testnet.mjs
import {
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Networks,
  nativeToScVal,
  Operation,
  rpc,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

const API = `${process.env.API_URL ?? 'http://127.0.0.1:8787'}/v1`;
const CONTRACT_ID = process.env.PRONTO_CONTRACT_ID;
if (!CONTRACT_ID) throw new Error('Set PRONTO_CONTRACT_ID');

const passphrase = Networks.TESTNET;
const horizon = new Horizon.Server('https://horizon-testnet.stellar.org');
const soroban = new rpc.Server('https://soroban-testnet.stellar.org');
const USDC = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

const step = (text) => console.log(`ok  ${text}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, text) {
  if (!condition) throw new Error(`FAILED: ${text}`);
}

async function call(path, { method = 'GET', body, token, expect = [200, 201] } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!expect.includes(res.status)) {
    throw new Error(`${method} ${path} answered ${res.status} ${JSON.stringify(data)}`);
  }
  return data;
}

/** Random RUC with a correct check digit. */
function testRuc() {
  const digits = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((total, weight, i) => total + weight * Number(digits[i]), 0);
  const check = (11 - (sum % 11)) % 10;
  return `${digits}${check}`;
}

async function submitClassic(keypair, operation) {
  const account = await horizon.loadAccount(keypair.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: passphrase })
    .addOperation(operation)
    .setTimeout(180)
    .build();
  tx.sign(keypair);
  return (await horizon.submitTransaction(tx)).hash;
}

async function newAccount() {
  const keypair = Keypair.random();
  const res = await fetch(`https://friendbot.stellar.org/?addr=${keypair.publicKey()}`);
  assert(res.ok, `Friendbot answered ${res.status}`);
  await submitClassic(keypair, Operation.changeTrust({ asset: USDC }));
  return keypair;
}

/** Test USDC bought with Friendbot XLM on the testnet order book. */
async function getTestUsdc(keypair, amount) {
  const quote = await horizon.strictReceivePaths([Asset.native()], USDC, amount).call();
  const best = quote.records[0];
  assert(best, 'no testnet path from XLM to USDC');
  return submitClassic(
    keypair,
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: (Number(best.source_amount) * 1.05).toFixed(7),
      destination: keypair.publicKey(),
      destAsset: USDC,
      destAmount: amount,
      path: best.path.map((p) =>
        p.asset_type === 'native' ? Asset.native() : new Asset(p.asset_code, p.asset_issuer),
      ),
    }),
  );
}

async function usdcBalance(publicKey) {
  const account = await horizon.loadAccount(publicKey);
  return account.balances.find((b) => b.asset_code === 'USDC')?.balance ?? '0';
}

async function login(keypair) {
  const address = keypair.publicKey();
  const challenge = await call('/auth/challenge', { method: 'POST', body: { address } });
  const tx = TransactionBuilder.fromXDR(challenge.challengeXdr, passphrase);
  tx.sign(keypair);
  return call('/auth/verify', { method: 'POST', body: { address, signedXdr: tx.toXDR() } });
}

async function invoke(keypair, fn, args) {
  const account = await soroban.getAccount(keypair.publicKey());
  const built = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: passphrase })
    .addOperation(new Contract(CONTRACT_ID).call(fn, ...args))
    .setTimeout(180)
    .build();
  const sim = await soroban.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) return { rejected: sim.error };
  const prepared = rpc.assembleTransaction(built, sim).build();
  prepared.sign(keypair);
  const sent = await soroban.sendTransaction(prepared);
  assert(sent.status !== 'ERROR', `${fn} was refused`);
  for (let i = 0; i < 40; i++) {
    const result = await soroban.getTransaction(sent.hash);
    if (result.status === 'SUCCESS') return { hash: sent.hash };
    assert(result.status !== 'FAILED', `${fn} failed on chain`);
    await sleep(1500);
  }
  throw new Error(`FAILED: ${fn} did not confirm`);
}

async function uploadTestDocument(token) {
  const bytes = new TextEncoder().encode('<?xml version="1.0"?><Invoice>E2E test</Invoice>');
  const slot = await call('/attachments/upload-url', {
    method: 'POST',
    token,
    body: { kind: 'xml', mime: 'application/xml', sizeBytes: bytes.byteLength },
  });
  const put = await fetch(slot.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': 'application/xml' },
    body: bytes,
  });
  assert(put.ok, `upload answered ${put.status}`);
  await call(`/attachments/${slot.attachmentId}/complete`, { method: 'POST', token });
  return slot.attachmentId;
}

async function register(keypair, legalName, profile) {
  const session = await login(keypair);
  assert(session.company === null, 'a new account must have no company');
  const company = await call('/companies', {
    method: 'POST',
    token: session.token,
    body: { ruc: testRuc(), legalName, sector: 'Pruebas', profile },
  });
  return { token: session.token, company };
}

const isoDay = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const bytes32 = (hex) =>
  nativeToScVal(
    Uint8Array.from(hex.match(/../g), (h) => Number.parseInt(h, 16)),
    { type: 'bytes' },
  );
const units = (decimal) => {
  const [whole, fraction = ''] = decimal.split('.');
  return BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, '0'));
};

const supplierKey = await newAccount();
const buyerKey = await newAccount();
step(`two testnet accounts funded with USDC enabled (buyer ${buyerKey.publicKey()})`);

const usdcTx = await getTestUsdc(buyerKey, '120.0000000');
step(`buyer got 120 test USDC from the testnet order book, tx ${usdcTx}`);

const supplier = await register(supplierKey, 'E2E Demo Proveedor SAC', 'supplier');
const buyer = await register(buyerKey, 'E2E Demo Comprador SAC', 'buyer');
step('wallet sign-in and registration for supplier and buyer');

const attachmentId = await uploadTestDocument(supplier.token);
const invoice = await call('/invoices', {
  method: 'POST',
  token: supplier.token,
  body: {
    buyerCompanyId: buyer.company.id,
    series: 'F001',
    number: String(Math.floor(Math.random() * 1e6) + 1),
    faceAmount: '100',
    currency: 'USDC',
    issueDate: isoDay(-1),
    dueDate: isoDay(25),
    attachmentIds: [attachmentId],
  },
});
step(`supplier sent an invoice for 100 USDC with a document (${invoice.displayStatus})`);

await call(`/invoices/${invoice.id}/confirm`, { method: 'POST', token: buyer.token });
step('buyer confirmed the invoice');

const draft = await call(`/invoices/${invoice.id}/offers/draft`, {
  method: 'POST',
  token: buyer.token,
  body: { discountBps: 150, validityDays: 7 },
});
assert(units(draft.netAmount) === units('98.5'), `net should be 98.50, got ${draft.netAmount}`);
step(`offer prepared: net ${draft.netAmount} for face 100 at 1.5%`);

const created = await invoke(buyerKey, 'create_offer', [
  bytes32(draft.offerIdHex),
  new Address(buyerKey.publicKey()).toScVal(),
  new Address(draft.supplierWallet).toScVal(),
  nativeToScVal(units('100'), { type: 'i128' }),
  nativeToScVal(units(draft.netAmount), { type: 'i128' }),
  nativeToScVal(BigInt(Math.floor(Date.parse(draft.expiresAt) / 1000)), { type: 'u64' }),
]);
assert(created.hash, `create_offer rejected: ${created.rejected}`);
const open = await call(`/offers/${draft.offerIdHex}/reconcile`, {
  method: 'POST',
  token: buyer.token,
  body: { txHash: created.hash },
});
assert(open.chainStatus === 'open' && open.txCreate === created.hash, 'offer should be open');
step(`buyer reserved the net in the contract, tx ${created.hash}`);

const before = await usdcBalance(supplierKey.publicKey());
const accepted = await invoke(supplierKey, 'accept', [bytes32(draft.offerIdHex)]);
assert(accepted.hash, `accept rejected: ${accepted.rejected}`);
const done = await call(`/offers/${draft.offerIdHex}/reconcile`, {
  method: 'POST',
  token: supplier.token,
  body: { txHash: accepted.hash },
});
assert(done.chainStatus === 'accepted' && done.acceptedAt, 'offer should be accepted');
const after = await usdcBalance(supplierKey.publicKey());
assert(units(after) - units(before) === units(draft.netAmount), 'supplier must receive the net');
step(`supplier collected ${draft.netAmount} USDC in the same transaction, tx ${accepted.hash}`);

const again = await invoke(supplierKey, 'accept', [bytes32(draft.offerIdHex)]);
assert(again.rejected, 'a second accept must be rejected');
step('a second accept is rejected by the contract');

const final = await call(`/invoices/${invoice.id}`, { token: supplier.token });
assert(final.displayStatus === 'collected', `invoice should be collected: ${final.displayStatus}`);
step('the API shows the invoice as collected');
console.log('ALL STEPS PASSED');
