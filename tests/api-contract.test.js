const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const createApp = require('../src/app');
const User = require('../src/models/User');
const accountService = require('../src/services/accountService');
const transactionService = require('../src/services/transactionService');
const notificationService = require('../src/services/notificationService');
const AppError = require('../src/utils/AppError');

const userId = new mongoose.Types.ObjectId();
const jwtSecret = 'bankflow-http-contract-test-secret';
let app;
let token;

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, JWT_SECRET: jwtSecret });
  app = createApp();
  token = jwt.sign({ id: userId, type: 'access' }, jwtSecret, { expiresIn: '5m' });
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, name: 'Asha' });
});

afterEach(() => jest.restoreAllMocks());

test('health and unmatched route keep their existing response shapes', async () => {
  await request(app).get('/health').expect(200, {
    success: true,
    status: 'ok',
    message: 'Server is running',
  });
  await request(app).get('/unknown').expect(404, {
    success: false,
    message: 'Route not found: /unknown',
  });
});

test.each([
  ['post', '/api/auth/logout'],
  ['get', '/api/auth/profile'],
  ['post', '/api/accounts'],
  ['get', '/api/accounts/me'],
  ['get', '/api/accounts/me/qr'],
  ['get', '/api/accounts/me/balance'],
  ['patch', '/api/accounts/me/status'],
  ['get', '/api/transactions'],
  ['post', '/api/transactions/deposit'],
  ['post', '/api/transactions/transfer'],
  ['get', '/api/notifications'],
  ['get', '/api/notifications/stream'],
  ['patch', '/api/notifications/677117100000000000000003/read'],
  ['post', '/api/beneficiaries'],
  ['get', '/api/beneficiaries'],
  ['delete', '/api/beneficiaries/677117100000000000000003'],
  ['post', '/api/transfers'],
  ['get', '/api/transfers/677117100000000000000003'],
])('%s %s rejects an unauthenticated request', async (method, path) => {
  await request(app)[method](path).expect(401, {
    success: false,
    message: 'Not authorized, no token provided',
  });
});

test('account lookup accepts the access cookie and preserves the empty-account response', async () => {
  const getMyAccount = jest.spyOn(accountService, 'getMyAccount')
    .mockRejectedValue(new AppError('Bank account not found', 404));

  await request(app).get('/api/accounts/me').set('Cookie', `accessToken=${token}`)
    .expect(404, { success: false, message: 'Bank account not found' });
  expect(getMyAccount).toHaveBeenCalledWith(userId);
});

test.each([
  ['/api/auth/register', 'Name, email, and password are required', { name: 'Asha', email: {}, password: 'example' }],
  ['/api/auth/login', 'Email and password are required', { email: 'asha@example.com', password: 123456 }],
])('%s returns a validation error for absent or non-string credentials', async (path, message, invalidBody) => {
  const expected = { success: false, message };
  await request(app).post(path).expect(400, expected);
  await request(app).post(path).send(invalidBody).expect(400, expected);
});

test('account status returns a validation error when the request body is absent', async () => {
  await request(app).patch('/api/accounts/me/status').set('Cookie', `accessToken=${token}`)
    .expect(400, { success: false, message: 'Status is required' });
});

test('transfer accepts a Bearer token and uses the authenticated user as sender', async () => {
  const data = {
    transaction: { id: 'transfer-id', amount: 12550, receiverName: 'Dev' },
    account: { accountNumber: '100012345678', balance: 100 },
  };
  const transferMoney = jest.spyOn(transactionService, 'transferMoney').mockResolvedValue(data);

  await request(app).post('/api/transactions/transfer')
    .set('Authorization', `Bearer ${token}`)
    .send({ toAccountNumber: '100087654321', amount: 12550 })
    .expect(201, { success: true, message: 'Transfer completed successfully', data });
  expect(transferMoney).toHaveBeenCalledWith(userId, '100087654321', 12550, undefined);
});

test('notification list keeps the debit payload supplied by the service', async () => {
  const notifications = [{ id: 'transfer-id', direction: 'debit', receiverName: 'Dev' }];
  const getNotifications = jest.spyOn(notificationService, 'getNotifications')
    .mockResolvedValue(notifications);

  await request(app).get('/api/notifications').set('Cookie', `accessToken=${token}`)
    .expect(200, { success: true, data: { notifications } });
  expect(getNotifications).toHaveBeenCalledWith(userId);
});

test('beneficiary and transfer endpoints validate input before querying the database', async () => {
  const cookie = `accessToken=${token}`;
  await request(app).post('/api/beneficiaries').set('Cookie', cookie).send({ accountNumber: 100012345678 })
    .expect(400, { success: false, message: 'Recipient account number must be a 12-digit string' });
  await request(app).post('/api/transfers').set('Cookie', cookie)
    .expect(400, { success: false, message: 'A valid Idempotency-Key header is required' });
  await request(app).post('/api/transfers').set('Cookie', cookie).set('Idempotency-Key', 'test-key')
    .expect(400, { success: false, message: 'Invalid source account ID' });
  await request(app).get('/api/transfers/invalid').set('Cookie', cookie)
    .expect(400, { success: false, message: 'Invalid transfer ID' });
});
