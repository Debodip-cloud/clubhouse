import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = process.env.CLUBHOUSE_TEST_URL ?? 'http://127.0.0.1:5080';
const staffCode = process.env.CLUBHOUSE_TEST_STAFF_CODE;
assert.ok(staffCode, 'Set CLUBHOUSE_TEST_STAFF_CODE to the API staff code.');

test('staff publishes a session; one guest gets the last place and can cancel', async () => {
  const title = `API test ${Date.now()}`;
  const input = {
    title, description: 'Two guests compete for one place.',
    topic: 'Python', venue: 'Test room', capacity: 1,
    startsAt: new Date(Date.now() + 3_600_000).toISOString(),
  };
  const publish = (code, overrides = {}) => fetch(base + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Staff-Code': code },
    body: JSON.stringify({ ...input, ...overrides }),
  });

  assert.equal((await publish('')).status, 401);
  assert.equal((await publish(staffCode, { capacity: 0 })).status, 400);

  const created = await publish(staffCode);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const resource = base + `/api/sessions/${id}`;
  const bookings = resource + '/bookings';

  const list = await (await fetch(base + '/api/sessions')).json();
  assert.equal(list.find(session => session.id === id)?.available, 1);

  const responses = await Promise.all([
    fetch(bookings, { method: 'POST' }),
    fetch(bookings, { method: 'POST' }),
  ]);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
  const rejected = await responses.find(response => response.status === 409).json();
  assert.equal(rejected.message, 'This session is fully booked.');

  const receipt = await responses.find(response => response.status === 201).json();
  const getAvailable = async () => (await (await fetch(resource)).json()).available;
  assert.equal(await getAvailable(), 0);
  assert.equal((await fetch(bookings + '/00000000-0000-4000-8000-000000000000', { method: 'DELETE' })).status, 204);
  assert.equal(await getAvailable(), 0);

  const cancel = () => fetch(bookings + '/' + receipt.bookingId, { method: 'DELETE' });
  assert.equal((await cancel()).status, 204);
  assert.equal((await cancel()).status, 204);
  assert.equal(await getAvailable(), 1);
});
