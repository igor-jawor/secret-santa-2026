// Run: node dev/test.js
const assert = require('assert');
const { loadBackend } = require('./gas-shim');

const b = loadBackend();
const ok = (r) => { assert.ok(r.ok, JSON.stringify(r)); return r.data; };
const fail = (r, re) => { assert.strictEqual(r.ok, false); if (re) assert.match(r.error, re); };

const names = ['Ann', 'Bob', 'Cid', 'Dee', 'Eve'];
const users = {};
names.forEach((n) => {
  const email = n.toLowerCase() + '@x.com';
  users[n] = { email, pin: ok(b.call({ action: 'register', name: n, email, groupCode: 'xmas' })).pin };
});

fail(b.call({ action: 'register', name: 'Zed', email: 'z@x.com', groupCode: 'nope' }), /group code/);
fail(b.call({ action: 'register', name: 'ann', email: 'other@x.com', groupCode: 'xmas' }), /name/);
fail(b.call({ action: 'register', name: 'Ann2', email: 'ANN@x.com', groupCode: 'xmas' }), /already/);
fail(b.call({ action: 'login', email: users.Ann.email, pin: '000000' }), /Invalid/);
assert.strictEqual(ok(b.call({ action: 'login', email: users.Ann.email, pin: users.Ann.pin })).answered, false);

// admin sees status only
fail(b.call({ action: 'adminStatus', adminPassword: 'bad' }), /admin password/);
fail(b.call({ action: 'adminDraw', adminPassword: 'admin' }), /Still waiting/);

names.forEach((n) => ok(b.call({ action: 'saveAnswers', ...users[n], answers: { q1: 'secret-' + n, q2: 'x' } })));
const st = ok(b.call({ action: 'adminStatus', adminPassword: 'admin' }));
assert.ok(st.participants.every((p) => p.answered));
assert.ok(!JSON.stringify(st).includes('secret-'), 'admin status must not leak answers');
fail(b.call({ action: 'addNote', ...users.Ann, kind: 'wish', comment: 'hi' }), /once the draw/);

const draw = ok(b.call({ action: 'adminDraw', adminPassword: 'admin' }));
assert.ok(!JSON.stringify(draw).includes('secret-'));
assert.strictEqual(draw.emails.sent, 5);
fail(b.call({ action: 'adminDraw', adminPassword: 'admin' }), /already/);
fail(b.call({ action: 'register', name: 'Late', email: 'l@x.com', groupCode: 'xmas' }), /already happened/);
fail(b.call({ action: 'saveAnswers', ...users.Ann, answers: { q1: 'x' } }), /no longer/);

// pairing is a derangement forming one cycle; emails don't reveal names by default
const match = {};
names.forEach((n) => { match[n] = ok(b.call({ action: 'me', ...users[n] })).match.name; });
assert.strictEqual(new Set(Object.values(match)).size, 5);
names.forEach((n) => assert.notStrictEqual(match[n], n));
let cur = 'Ann', seen = 0;
do { cur = match[cur]; seen++; } while (cur !== 'Ann');
assert.strictEqual(seen, 5);
assert.ok(b.outbox.filter((m) => /match is ready/.test(m.subject)).every((m) => !names.some((n) => m.body.includes('buying a gift for: '))));
const annMatch = ok(b.call({ action: 'me', ...users.Ann })).match;
assert.strictEqual(annMatch.answers.q1, 'secret-' + annMatch.name);

// wishes and ideas visibility
const santaOfBob = names.find((n) => match[n] === 'Bob');
let bob = ok(b.call({ action: 'addNote', ...users.Bob, kind: 'wish', link: 'https://example.com/a', comment: 'nice' }));
assert.strictEqual(bob.wishes.length, 1);
fail(b.call({ action: 'addNote', ...users.Bob, kind: 'wish', link: 'javascript:alert(1)' }), /http/);
assert.strictEqual(ok(b.call({ action: 'me', ...users[santaOfBob] })).match.wishes.length, 1);
const other = names.find((n) => n !== 'Bob' && n !== santaOfBob);
assert.ok(!JSON.stringify(ok(b.call({ action: 'me', ...users[other] }))).includes('example.com/a'));
let sb = ok(b.call({ action: 'addNote', ...users[santaOfBob], kind: 'idea', comment: 'buy socks' }));
assert.strictEqual(sb.match.ideas.length, 1);
assert.ok(!JSON.stringify(ok(b.call({ action: 'me', ...users.Bob }))).includes('buy socks'), 'ideas are private to Santa');
fail(b.call({ action: 'deleteNote', ...users.Bob, id: sb.match.ideas[0].id }), /not found/);
sb = ok(b.call({ action: 'deleteNote', ...users[santaOfBob], id: sb.match.ideas[0].id }));
assert.strictEqual(sb.match.ideas.length, 0);

// reset and redraw
ok(b.call({ action: 'addNote', ...users[santaOfBob], kind: 'idea', comment: 'tmp' }));
ok(b.call({ action: 'adminReset', adminPassword: 'admin' }));
assert.strictEqual(ok(b.call({ action: 'me', ...users.Ann })).match, null);
assert.strictEqual(ok(b.call({ action: 'me', ...users.Bob })).wishes.length, 1);
ok(b.call({ action: 'adminRemove', adminPassword: 'admin', name: other }));
ok(b.call({ action: 'adminDraw', adminPassword: 'admin' }));
assert.strictEqual(ok(b.call({ action: 'me', ...users[santaOfBob] })).match.ideas.length, 0);

// lockout
fail(b.call({ action: 'login', email: users[santaOfBob].email, pin: '1' }), /Invalid/);
for (let i = 0; i < 4; i++) b.call({ action: 'login', email: users[santaOfBob].email, pin: '1' });
fail(b.call({ action: 'login', email: users[santaOfBob].email, pin: users[santaOfBob].pin }), /Too many/);

console.log('All backend tests passed');
