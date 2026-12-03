/**
 * Secret Santa backend (Google Apps Script, bound to a Google Sheet).
 *
 * Script Properties (Project Settings > Script properties):
 *   GROUP_CODE        shared code friends need to join            (required)
 *   ADMIN_PASSWORD    password for admin.html                     (required)
 *   SITE_URL          public URL of the GitHub Pages site         (recommended, used in emails)
 *   EMAIL_REVEALS_NAME  "true" to put the giftee's name in the email.
 *                     Default "false": emails only say the match is ready, so the pairing
 *                     is not stored in the sender's Gmail Sent folder.
 */

var MAX_NOTES_PER_AUTHOR = 50;
var MAX_FAILURES = 5;
var LOCK_MINUTES = 15;

var SHEETS = {
  Participants: ['id', 'name', 'email', 'pinHash', 'answers', 'answeredAt', 'createdAt', 'failures', 'lockUntil'],
  Assignments: ['giverId', 'receiverId'],
  Notes: ['id', 'authorId', 'aboutId', 'kind', 'link', 'comment', 'createdAt']
};

function UserError(message) {
  this.message = message;
}

/* ---------- web app entry points ---------- */

function doGet() {
  return json_({ ok: true, service: 'secret-santa' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var handler = HANDLERS[req.action];
    if (!handler) throw new UserError('Unknown action.');
    return json_({ ok: true, data: handler(req) });
  } catch (err) {
    if (err instanceof UserError) return json_({ ok: false, error: err.message });
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: 'Something went wrong. Please try again.' });
  } finally {
    lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

var HANDLERS = {
  register: register_,
  login: function (req) { return me_(auth_(req)); },
  me: function (req) { return me_(auth_(req)); },
  saveAnswers: saveAnswers_,
  addNote: addNote_,
  deleteNote: deleteNote_,
  adminStatus: adminStatus_,
  adminDraw: adminDraw_,
  adminReset: adminReset_,
  adminResend: adminResend_,
  adminRemove: adminRemove_
};

/* ---------- participants ---------- */

function register_(req) {
  requireProp_('GROUP_CODE');
  if (String(req.groupCode || '').trim() !== prop_('GROUP_CODE')) throw new UserError('Wrong group code.');
  if (isDrawn_()) throw new UserError('The draw has already happened, so no new people can join.');

  var name = String(req.name || '').trim().replace(/\s+/g, ' ');
  var email = normEmail_(req.email);
  if (!name || name.length > 60) throw new UserError('Please enter a name (max 60 characters).');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new UserError('Please enter a valid email address.');

  var rows = readRows_('Participants');
  rows.forEach(function (p) {
    if (p.email === email) throw new UserError('That email is already registered. Use "Log in" instead.');
    if (p.name.toLowerCase() === name.toLowerCase()) throw new UserError('Someone with that name is already registered. Add a surname or initial.');
  });

  var pin = String(Math.floor(100000 + Math.random() * 900000));
  appendRow_('Participants', {
    id: Utilities.getUuid(), name: name, email: email, pinHash: hashPin_(email, pin),
    answers: '', answeredAt: '', createdAt: new Date().toISOString(), failures: 0, lockUntil: ''
  });

  trySend_(email, 'Your Secret Santa PIN',
    'Hi ' + name + ',\n\nYou are signed up for Secret Santa!\n\nLog in with your email and this PIN: ' + pin + '\n' +
    (prop_('SITE_URL') ? '\n' + prop_('SITE_URL') + '\n' : '') + '\nKeep it to yourself.');
  return { pin: pin };
}

function auth_(req) {
  var email = normEmail_(req.email);
  var p = readRows_('Participants').filter(function (r) { return r.email === email; })[0];
  var bad = new UserError('Invalid email or PIN.');
  if (!p) { Utilities.sleep(500); throw bad; }
  if (p.lockUntil && new Date(p.lockUntil) > new Date()) {
    throw new UserError('Too many wrong attempts. Try again in a few minutes.');
  }
  if (hashPin_(email, String(req.pin || '').trim()) !== p.pinHash) {
    p.failures = Number(p.failures || 0) + 1;
    if (p.failures >= MAX_FAILURES) {
      p.failures = 0;
      p.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000).toISOString();
    }
    updateRow_('Participants', p);
    throw bad;
  }
  if (Number(p.failures) || p.lockUntil) {
    p.failures = 0;
    p.lockUntil = '';
    updateRow_('Participants', p);
  }
  return p;
}

function me_(p) {
  var drawn = isDrawn_();
  var notes = readRows_('Notes');
  var out = {
    name: p.name,
    email: p.email,
    answers: parse_(p.answers),
    answered: !!p.answeredAt,
    drawn: drawn,
    wishes: notes.filter(function (n) { return n.authorId === p.id && n.kind === 'wish'; }).map(publicNote_),
    match: null
  };
  if (drawn) {
    var receiver = receiverOf_(p.id);
    if (receiver) {
      out.match = {
        name: receiver.name,
        answers: parse_(receiver.answers),
        wishes: notes.filter(function (n) { return n.authorId === receiver.id && n.kind === 'wish'; }).map(publicNote_),
        ideas: notes.filter(function (n) { return n.authorId === p.id && n.kind === 'idea'; }).map(publicNote_)
      };
    }
  }
  return out;
}

function saveAnswers_(req) {
  var p = auth_(req);
  if (isDrawn_()) throw new UserError('The draw has happened, answers can no longer be changed.');
  var a = req.answers;
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw new UserError('Invalid answers.');
  var clean = {};
  var keys = Object.keys(a);
  if (!keys.length || keys.length > 12) throw new UserError('Invalid answers.');
  keys.forEach(function (k) {
    if (!/^[a-zA-Z0-9_]{1,20}$/.test(k)) throw new UserError('Invalid answers.');
    var v = String(a[k] == null ? '' : a[k]).trim();
    if (v.length > 1000) throw new UserError('Answers are limited to 1000 characters each.');
    clean[k] = v;
  });
  p.answers = JSON.stringify(clean);
  p.answeredAt = new Date().toISOString();
  updateRow_('Participants', p);
  return me_(p);
}

/* ---------- gift ideas ---------- */

// kind "wish": written by the giftee about themselves, visible to their Santa.
// kind "idea": written by a Santa about their giftee, visible only to that Santa.
function addNote_(req) {
  var p = auth_(req);
  if (!isDrawn_()) throw new UserError('Gift ideas open once the draw has happened.');
  var kind = req.kind === 'idea' ? 'idea' : 'wish';
  var link = String(req.link || '').trim();
  var comment = String(req.comment || '').trim();
  if (!link && !comment) throw new UserError('Add a link or a comment.');
  if (link && (!/^https?:\/\/[^\s]+$/i.test(link) || link.length > 500)) throw new UserError('The link must start with http:// or https://.');
  if (comment.length > 1000) throw new UserError('Comments are limited to 1000 characters.');

  var aboutId = p.id;
  if (kind === 'idea') {
    var receiver = receiverOf_(p.id);
    if (!receiver) throw new UserError('You have no match yet.');
    aboutId = receiver.id;
  }
  var mine = readRows_('Notes').filter(function (n) { return n.authorId === p.id; });
  if (mine.length >= MAX_NOTES_PER_AUTHOR) throw new UserError('You have reached the limit of ' + MAX_NOTES_PER_AUTHOR + ' entries.');
  appendRow_('Notes', {
    id: Utilities.getUuid(), authorId: p.id, aboutId: aboutId, kind: kind,
    link: link, comment: comment, createdAt: new Date().toISOString()
  });
  return me_(p);
}

function deleteNote_(req) {
  var p = auth_(req);
  var note = readRows_('Notes').filter(function (n) { return n.id === req.id && n.authorId === p.id; })[0];
  if (!note) throw new UserError('Entry not found.');
  deleteRow_('Notes', note);
  return me_(p);
}

function publicNote_(n) {
  return { id: n.id, link: n.link, comment: n.comment, createdAt: n.createdAt };
}

/* ---------- admin (status only, never answers or pairings) ---------- */

function admin_(req) {
  requireProp_('ADMIN_PASSWORD');
  if (String(req.adminPassword || '') !== prop_('ADMIN_PASSWORD')) {
    Utilities.sleep(1000);
    throw new UserError('Wrong admin password.');
  }
}

function adminStatus_(req) {
  admin_(req);
  var rows = readRows_('Participants');
  return {
    drawn: isDrawn_(),
    participants: rows.map(function (p) { return { name: p.name, answered: !!p.answeredAt }; })
  };
}

function adminDraw_(req) {
  admin_(req);
  if (isDrawn_()) throw new UserError('The draw has already been run. Use reset first to redraw.');
  var rows = readRows_('Participants');
  if (rows.length < 3) throw new UserError('You need at least 3 participants.');
  var pending = rows.filter(function (p) { return !p.answeredAt; }).map(function (p) { return p.name; });
  if (pending.length) throw new UserError('Still waiting for: ' + pending.join(', ') + '.');

  var ids = rows.map(function (p) { return p.id; });
  for (var i = ids.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
  }
  // One big cycle: nobody draws themselves and everyone gives and receives exactly once.
  ids.forEach(function (id, k) {
    appendRow_('Assignments', { giverId: id, receiverId: ids[(k + 1) % ids.length] });
  });
  PropertiesService.getScriptProperties().setProperty('DRAWN', 'true');
  return { drawn: true, emails: sendMatchEmails_() };
}

function adminReset_(req) {
  admin_(req);
  clearRows_('Assignments');
  readRows_('Notes').filter(function (n) { return n.kind === 'idea'; }).reverse().forEach(function (n) { deleteRow_('Notes', n); });
  PropertiesService.getScriptProperties().deleteProperty('DRAWN');
  return { drawn: false };
}

function adminResend_(req) {
  admin_(req);
  if (!isDrawn_()) throw new UserError('Run the draw first.');
  return { emails: sendMatchEmails_() };
}

function adminRemove_(req) {
  admin_(req);
  if (isDrawn_()) throw new UserError('Reset the draw before removing people.');
  var p = readRows_('Participants').filter(function (r) { return r.name === req.name; })[0];
  if (!p) throw new UserError('Participant not found.');
  readRows_('Notes').filter(function (n) { return n.authorId === p.id; }).reverse().forEach(function (n) { deleteRow_('Notes', n); });
  deleteRow_('Participants', p);
  return adminStatus_(req);
}

function sendMatchEmails_() {
  var participants = readRows_('Participants');
  var byId = {};
  participants.forEach(function (p) { byId[p.id] = p; });
  var reveal = prop_('EMAIL_REVEALS_NAME') === 'true';
  var site = prop_('SITE_URL');
  var sent = 0, failed = 0;
  readRows_('Assignments').forEach(function (a) {
    var giver = byId[a.giverId], receiver = byId[a.receiverId];
    if (!giver || !receiver) return;
    var body = 'Hi ' + giver.name + ',\n\nThe Secret Santa draw is done!\n\n' +
      (reveal
        ? 'You are buying a gift for: ' + receiver.name + '\n\n'
        : 'Log in to the website to see who you are buying a gift for.\n\n') +
      (site ? site + '\n\n' : '') + 'Shh, keep it secret!';
    if (trySend_(giver.email, 'Your Secret Santa match is ready', body)) sent++; else failed++;
  });
  return { sent: sent, failed: failed };
}

/* ---------- helpers ---------- */

function trySend_(to, subject, body) {
  try {
    MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Secret Santa' });
    return true;
  } catch (err) {
    console.error('Email failed: ' + err);
    return false;
  }
}

function receiverOf_(giverId) {
  var a = readRows_('Assignments').filter(function (r) { return r.giverId === giverId; })[0];
  if (!a) return null;
  return readRows_('Participants').filter(function (p) { return p.id === a.receiverId; })[0] || null;
}

function isDrawn_() {
  return prop_('DRAWN') === 'true';
}

function prop_(k) {
  return PropertiesService.getScriptProperties().getProperty(k) || '';
}

function requireProp_(k) {
  if (!prop_(k)) throw new UserError('The server is not configured yet (missing ' + k + ').');
}

function normEmail_(e) {
  return String(e || '').trim().toLowerCase();
}

function parse_(s) {
  try { return s ? JSON.parse(s) : {}; } catch (e) { return {}; }
}

function hashPin_(email, pin) {
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('SALT');
  if (!salt) {
    salt = Utilities.getUuid();
    props.setProperty('SALT', salt);
  }
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + email + ':' + pin, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}

/* ---------- sheet access ---------- */

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    var cols = SHEETS[name];
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@'); // keep everything as plain text
  }
  return sh;
}

function readRows_(name) {
  var sh = sheet_(name), cols = SHEETS[name], last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues().map(function (vals, i) {
    var o = { _row: i + 2 };
    cols.forEach(function (c, k) { o[c] = vals[k] === null || vals[k] === undefined ? '' : String(vals[k]); });
    return o;
  });
}

function rowValues_(name, obj) {
  return SHEETS[name].map(function (c) { return obj[c] === undefined ? '' : String(obj[c]); });
}

function appendRow_(name, obj) {
  var sh = sheet_(name);
  var row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, SHEETS[name].length).setValues([rowValues_(name, obj)]);
}

function updateRow_(name, obj) {
  sheet_(name).getRange(obj._row, 1, 1, SHEETS[name].length).setValues([rowValues_(name, obj)]);
}

function deleteRow_(name, obj) {
  sheet_(name).deleteRow(obj._row);
}

function clearRows_(name) {
  var sh = sheet_(name), last = sh.getLastRow();
  if (last > 1) sh.deleteRows(2, last - 1);
}
