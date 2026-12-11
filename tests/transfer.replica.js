const assert = require('node:assert/strict');
const { describe, test, before, after, beforeEach } = require('node:test');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const createApp = require('../src/app');
const Account = require('../src/models/Account');
const Beneficiary = require('../src/models/Beneficiary');
const BeneficiaryLookupWindow = require('../src/models/BeneficiaryLookupWindow');
const LedgerEntry = require('../src/models/LedgerEntry');
const Transaction = require('../src/models/Transaction');
const Transfer = require('../src/models/Transfer');
const User = require('../src/models/User');

const uri = process.env.BANKFLOW_TEST_MONGO_URI;

describe('Phase 4 with a MongoDB replica set', { skip: !uri }, () => {
  const secret = 'phase-four-integration-test-secret';
  const models = [User, Account, Beneficiary, BeneficiaryLookupWindow, Transaction, Transfer, LedgerEntry];
  let app;
  let sender;
  let receiver;
  let stranger;

  before(async () => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(uri).hostname)) {
      throw new Error('BANKFLOW_TEST_MONGO_URI must point to a local test replica set');
    }
    await mongoose.connect(uri, {
      dbName: `bankflow_phase4_test_${randomUUID().replaceAll('-', '')}`,
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all(models.map((model) => model.init()));
  }, { timeout: 15000 });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      try {
        await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    }
  });

  beforeEach(async () => {
    Object.assign(process.env, {
      JWT_SECRET: secret,
      NODE_ENV: 'test',
      TRANSFER_MAX_AMOUNT_PAISE: '1000',
      TRANSFER_DAILY_LIMIT_PAISE: '1500',
    });
    await Promise.all(models.map((model) => model.deleteMany({})));
    const users = [
      { name: 'Asha Sharma', email: 'sender@example.test' },
      { name: 'Dev Singh', email: 'receiver@example.test' },
      { name: 'Una Related', email: 'stranger@example.test' },
    ];
    const { insertedIds } = await User.collection.insertMany(users);
    const accounts = await Account.insertMany(users.map((_, index) => ({
      userId: insertedIds[index],
      accountNumber: `10000000000${index + 1}`,
      upiId: `member${index}@bankflow`,
      balance: index === 0 ? 3000 : 0,
    })));
    [sender, receiver, stranger] = accounts.map((account) => ({
      account,
      token: jwt.sign({ id: String(account.userId), type: 'access' }, secret, { expiresIn: '5m' }),
    }));
    app = createApp();
  });

  const api = (person, method, path) => request(app)[method](path).set('Authorization', `Bearer ${person.token}`);

  const addRecipient = async (recipient = receiver) => {
    const result = await api(sender, 'post', '/api/beneficiaries')
      .send({ accountNumber: recipient.account.accountNumber, nickname: '  Friend  ' }).expect(201);
    return result.body.data.beneficiary;
  };

  const submit = (beneficiary, key, amount, fields = {}) => api(sender, 'post', '/api/transfers')
    .set('Idempotency-Key', key)
    .send({ sourceId: sender.account.id, beneficiaryId: beneficiary.id, amount, ...fields });

  const balances = async () => {
    const accounts = await Account.find({ _id: { $in: [sender.account.id, receiver.account.id] } })
      .sort({ accountNumber: 1 }).lean();
    return accounts.map((account) => account.balance);
  };

  test('returns only masked recipient data and scopes listing and deletion to the owner', async () => {
    const beneficiary = await addRecipient();
    assert.match(beneficiary.id, /^[a-f0-9]{24}$/);
    assert(Number.isFinite(Date.parse(beneficiary.createdAt)));
    assert.deepEqual(beneficiary, {
      id: beneficiary.id,
      nickname: 'Friend',
      recipient: { accountLast4: '0002', maskedName: 'D*** S***', status: 'active' },
      createdAt: beneficiary.createdAt,
    });
    await api(sender, 'get', '/api/beneficiaries').expect(200, {
      success: true, data: { beneficiaries: [beneficiary] },
    });
    await api(stranger, 'get', '/api/beneficiaries').expect(200, {
      success: true, data: { beneficiaries: [] },
    });
    await api(sender, 'post', '/api/beneficiaries')
      .send({ accountNumber: receiver.account.accountNumber }).expect(409);
    await api(sender, 'post', '/api/beneficiaries')
      .send({ accountNumber: sender.account.accountNumber }).expect(400);
    await api(stranger, 'delete', `/api/beneficiaries/${beneficiary.id}`).expect(404);
    await api(sender, 'delete', `/api/beneficiaries/${beneficiary.id}`).expect(204);
    await submit(beneficiary, 'removed', 100).expect(404);
  });

  test('rate limits repeated recipient lookups and provides a retry time', async (t) => {
    const testTime = Date.now() + 60_000;
    t.mock.method(Date, 'now', () => testTime);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await api(sender, 'post', '/api/beneficiaries').send({ accountNumber: '100000000099' }).expect(404);
    }
    const response = await api(sender, 'post', '/api/beneficiaries')
      .send({ accountNumber: '100000000099' }).expect(429);
    assert(Number(response.headers['retry-after']) > 0);
    await api(stranger, 'post', '/api/beneficiaries')
      .send({ accountNumber: receiver.account.accountNumber }).expect(201);
  });

  test('posts a balanced transfer, replays the original receipt and limits receipt access to participants', async () => {
    const beneficiary = await addRecipient();
    const response = await submit(beneficiary, 'first', 700, { note: '  Lunch  ' }).expect(201);
    const { transfer, account } = response.body.data;
    assert.match(transfer.id, /^[a-f0-9]{24}$/);
    assert(Number.isFinite(Date.parse(transfer.createdAt)));
    assert.deepEqual(transfer, {
      id: transfer.id, amount: 700, currency: 'INR', status: 'completed', direction: 'debit',
      sourceAccountLast4: '0001', destinationAccountLast4: '0002', note: 'Lunch', createdAt: transfer.createdAt,
    });
    assert.deepEqual(account, { id: sender.account.id, balance: 2300 });
    assert.deepEqual(await balances(), [2300, 700]);
    const entries = await LedgerEntry.find({ transactionId: transfer.id }).sort({ signedAmountMinor: 1 }).lean();
    assert.deepEqual(entries.map((entry) => [entry.signedAmountMinor, entry.balanceBefore, entry.balanceAfter]),
      [[-700, 3000, 2300], [700, 0, 700]]);
    assert(entries.every((entry) => entry.currency === 'INR'));

    await submit(beneficiary, 'second', 100).expect(201);
    await api(sender, 'delete', `/api/beneficiaries/${beneficiary.id}`).expect(204);
    await submit(beneficiary, 'first', 700, { note: 'Lunch' }).expect(200, response.body);
    await submit(beneficiary, 'first', 701, { note: 'Lunch' }).expect(409);
    assert.deepEqual(await balances(), [2200, 800]);
    await api(sender, 'get', `/api/transfers/${transfer.id}`).expect(200, { success: true, data: { transfer } });
    await api(receiver, 'get', `/api/transfers/${transfer.id}`)
      .expect(200, { success: true, data: { transfer: { ...transfer, direction: 'credit' } } });
    await api(stranger, 'get', `/api/transfers/${transfer.id}`).expect(404);
    const history = await api(receiver, 'get', '/api/transactions?type=transfer').expect(200);
    const row = history.body.data.transactions.find((item) => item.id === transfer.id);
    assert.equal(row.amount, 700);
    assert.equal(row.direction, 'credit');
    assert.equal(row.senderName, null);
    assert.equal(row.receiverName, null);
    const notifications = await api(receiver, 'get', '/api/notifications').expect(200);
    const notification = notifications.body.data.notifications.find((item) => item.id === transfer.id);
    assert.equal(notification.direction, 'credit');
    assert.equal(notification.amount, 700);
    assert.equal(notification.senderName, null);
  });

  test('rejects a blocked recipient, invalid amounts and unowned source accounts', async () => {
    const beneficiary = await addRecipient();
    await submit(beneficiary, 'fractional', 1.5).expect(400);
    await submit(beneficiary, 'max', 1001).expect(409);
    await submit(beneficiary, 'source', 300, { sourceId: stranger.account.id }).expect(404);
    await Account.updateOne({ _id: receiver.account.id }, { status: 'blocked' });
    await submit(beneficiary, 'blocked', 500).expect(403);
    assert.deepEqual(await balances(), [3000, 0]);
    assert.equal(await Transfer.countDocuments(), 0);
  });

  test('rolls back balances, journal and ledger when the final receipt write fails', async (t) => {
    const beneficiary = await addRecipient();
    t.mock.method(Transfer.prototype, 'save', async () => {
      throw new Error('Injected receipt write failure');
    }, { times: 1 });
    await submit(beneficiary, 'rollback', 1000).expect(500);
    assert.deepEqual(await balances(), [3000, 0]);
    assert.equal(await LedgerEntry.countDocuments(), 0);
    assert.equal(await Transaction.countDocuments(), 0);
    await submit(beneficiary, 'rollback', 1000).expect(201);
    assert.deepEqual(await balances(), [2000, 1000]);
  });

  test('concurrent requests with the same key post once', async () => {
    const beneficiary = await addRecipient();
    const results = await Promise.all([
      submit(beneficiary, 'shared', 400),
      submit(beneficiary, 'shared', 400),
    ]);
    assert.deepEqual(results.map((response) => response.status).sort(), [200, 201]);
    assert.deepEqual(results[0].body, results[1].body);
    assert.deepEqual(await balances(), [2600, 400]);
    assert.equal(await Transfer.countDocuments(), 1);
    assert.equal(await LedgerEntry.countDocuments(), 2);
  });

  for (const [starting, amount, message] of [
    [1000, 700, 'Insufficient balance'],
    [3000, 800, 'Transfer would exceed the daily transfer limit'],
  ]) {
    test(`concurrent different keys respect limits with starting balance ${starting}`, async () => {
      await Account.updateOne({ _id: sender.account.id }, { balance: starting });
      const beneficiary = await addRecipient();
      const results = await Promise.all([
        submit(beneficiary, 'concurrent-a', amount),
        submit(beneficiary, 'concurrent-b', amount),
      ]);
      assert.deepEqual(results.map((response) => response.status).sort(), [201, 409]);
      assert.equal(results.find((response) => response.status === 409).body.message, message);
      assert.deepEqual(await balances(), [starting - amount, amount]);
      assert.equal(await Transfer.countDocuments(), 1);
    });
  }

  test('uses the same UTC daily limit for existing, legacy and beneficiary-based transfers', async () => {
    const beneficiary = await addRecipient();
    const existing = {
      fromAccount: sender.account.id,
      toAccount: receiver.account.id,
      amount: 500,
      type: 'transfer',
      status: 'completed',
    };
    await Transaction.create({ ...existing, createdAt: new Date(Date.now() - 172_800_000), amount: 1000 });
    await Transaction.create(existing);
    const legacyTransfer = () => api(sender, 'post', '/api/transactions/transfer')
      .set('Idempotency-Key', 'legacy')
      .send({ toAccountNumber: receiver.account.accountNumber, amount: 500 });
    const legacy = await legacyTransfer().expect(201);
    assert.equal(legacy.body.data.transaction.receiverName, 'Dev Singh');
    await legacyTransfer().expect(201, legacy.body);
    await submit(beneficiary, 'too-much', 501).expect(409);
    await submit(beneficiary, 'exact', 500).expect(201);
    assert.deepEqual(await balances(), [2000, 1000]);
  });

  test('deposits use the same balanced ledger posting service', async () => {
    const result = await api(receiver, 'post', '/api/transactions/deposit').send({ amount: 200 }).expect(201);
    const entries = await LedgerEntry.find({ transactionId: result.body.data.transaction.id })
      .sort({ signedAmountMinor: 1 }).lean();
    assert.deepEqual(entries.map((entry) => [entry.ledgerAccountId, entry.signedAmountMinor]), [
      ['system:demo-funding', -200],
      [`account:${receiver.account.id}`, 200],
    ]);
    assert.deepEqual(await balances(), [3000, 200]);
  });
});
