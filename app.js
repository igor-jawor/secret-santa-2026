(function () {
  'use strict';
  var CFG = window.SS_CONFIG;

  /* ---------- helpers ---------- */
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') n.textContent = props[k];
      else if (k === 'class') n.className = props[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function $(id) { return document.getElementById(id); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function show(msg, ok) {
    var box = $('msg');
    if (!box) return;
    clear(box);
    if (msg) box.appendChild(el('div', { class: 'msg ' + (ok ? 'ok' : 'error'), role: 'alert', text: msg }));
  }

  function api(action, data) {
    if (!CFG.BACKEND_URL) {
      return Promise.reject(new Error('The site is not connected to a backend yet. Set BACKEND_URL in config.js.'));
    }
    var body = Object.assign({ action: action }, data || {});
    return fetch(CFG.BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (!res.ok) throw new Error(res.error || 'Request failed.');
      return res.data;
    }, function () { throw new Error('Could not reach the server. Check your connection and try again.'); });
  }

  function busy(btn, promise) {
    btn.disabled = true;
    return promise.then(function (v) { btn.disabled = false; return v; }, function (e) { btn.disabled = false; throw e; });
  }

  var SKEY = 'ss_auth', AKEY = 'ss_admin';
  function getAuth() { try { return JSON.parse(sessionStorage.getItem(SKEY)); } catch (e) { return null; } }
  function setAuth(a) { sessionStorage.setItem(SKEY, JSON.stringify(a)); }
  function logout() { sessionStorage.removeItem(SKEY); sessionStorage.removeItem(AKEY); location.href = 'index.html'; }

  function call(action, data) {
    var a = getAuth();
    if (!a) { location.href = 'index.html'; return Promise.reject(new Error('Not logged in.')); }
    return api(action, Object.assign({ email: a.email, pin: a.pin }, data || {})).catch(function (e) {
      if (/Invalid email or PIN/.test(e.message)) { sessionStorage.removeItem(SKEY); location.href = 'index.html'; }
      throw e;
    });
  }

  function safeLink(url) {
    return /^https?:\/\//i.test(url) ? url : null;
  }

  function banner() {
    if (!CFG.BACKEND_URL && $('banner')) {
      $('banner').appendChild(el('div', { class: 'msg error', text: 'Backend not configured: set BACKEND_URL in config.js (see README).' }));
    }
  }

  function bindLogout() { if ($('logout')) $('logout').addEventListener('click', logout); }

  /* ---------- index ---------- */
  function pageIndex() {
    function tab(join) {
      $('join-form').classList.toggle('hidden', !join);
      $('login-form').classList.toggle('hidden', join);
      $('tab-join').className = join ? 'active' : 'secondary';
      $('tab-login').className = join ? 'secondary' : 'active';
      show('');
    }
    $('tab-join').addEventListener('click', function () { tab(true); });
    $('tab-login').addEventListener('click', function () { tab(false); });

    $('join-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('j-email').value.trim();
      busy(e.submitter || $('join-form').querySelector('button'), api('register', {
        name: $('j-name').value, email: email, groupCode: $('j-code').value
      })).then(function (d) {
        setAuth({ email: email.toLowerCase(), pin: d.pin });
        $('pin-value').textContent = d.pin;
        $('auth-card').classList.add('hidden');
        $('pin-card').classList.remove('hidden');
      }).catch(function (err) { show(err.message); });
    });

    $('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('l-email').value.trim().toLowerCase(), pin = $('l-pin').value.trim();
      busy(e.submitter || $('login-form').querySelector('button'), api('login', { email: email, pin: pin })).then(function () {
        setAuth({ email: email, pin: pin });
        location.href = 'dashboard.html';
      }).catch(function (err) { show(err.message); });
    });
  }

  /* ---------- questions ---------- */
  function pageQuestions() {
    var form = $('q-form');
    call('me').then(function (me) {
      if (me.drawn) { location.href = 'dashboard.html'; return; }
      CFG.QUESTIONS.forEach(function (q) {
        form.appendChild(el('label', { for: 'f-' + q.id, text: q.label + (q.optional ? ' (optional)' : '') }));
        var t = el('textarea', { id: 'f-' + q.id, maxlength: '1000', placeholder: q.placeholder || '' });
        if (!q.optional) t.required = true;
        t.value = me.answers[q.id] || '';
        form.appendChild(t);
      });
      form.appendChild(el('button', { type: 'submit', text: me.answered ? 'Update answers' : 'Save answers' }));
    }).catch(function (e) { show(e.message); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var answers = {};
      CFG.QUESTIONS.forEach(function (q) { answers[q.id] = $('f-' + q.id).value; });
      busy(form.querySelector('button'), call('saveAnswers', { answers: answers })).then(function () {
        location.href = 'dashboard.html';
      }).catch(function (err) { show(err.message); });
    });
  }

  /* ---------- dashboard ---------- */
  function answersList(answers) {
    var dl = el('dl', { class: 'answers' });
    CFG.QUESTIONS.forEach(function (q) {
      dl.appendChild(el('dt', { text: q.label }));
      dl.appendChild(el('dd', { text: (answers && answers[q.id]) || '–' }));
    });
    return dl;
  }

  function noteItem(n, onDelete) {
    var body = el('div', { class: 'body' });
    var href = n.link && safeLink(n.link);
    if (href) body.appendChild(el('a', { href: href, target: '_blank', rel: 'noopener noreferrer', text: n.link }));
    if (n.link && n.comment) body.appendChild(document.createElement('br'));
    if (n.comment) body.appendChild(document.createTextNode(n.comment));
    var li = el('li', {}, [body]);
    if (onDelete) li.appendChild(el('button', { class: 'secondary small', type: 'button', text: 'Delete', onclick: function () { onDelete(n.id); } }));
    return li;
  }

  function noteList(notes, onDelete, emptyText) {
    var ul = el('ul', { class: 'plain' });
    if (!notes.length) ul.appendChild(el('li', {}, [el('span', { class: 'muted', text: emptyText })]));
    notes.forEach(function (n) { ul.appendChild(noteItem(n, onDelete)); });
    return ul;
  }

  function noteForm(kind, refresh) {
    var link = el('input', { type: 'url', placeholder: 'https://…  (optional)', maxlength: '500', 'aria-label': 'Link' });
    var comment = el('textarea', { placeholder: 'Comment (optional)', maxlength: '1000', 'aria-label': 'Comment' });
    var btn = el('button', { type: 'submit', text: 'Add' });
    var form = el('form', {}, [link, comment, btn]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      busy(btn, call('addNote', { kind: kind, link: link.value, comment: comment.value })).then(function (me) {
        refresh(me);
      }).catch(function (err) { show(err.message); });
    });
    return form;
  }

  function pageDashboard() {
    var content = $('content');

    function render(me) {
      show('');
      clear(content);
      $('who').textContent = me.name;

      if (!me.answered) {
        content.appendChild(el('div', { class: 'card' }, [
          el('h2', { text: 'Welcome, ' + me.name + '!' }),
          el('p', { text: 'First, answer a few questions so your Santa can pick something you will love.' }),
          el('a', { class: 'btn', href: 'questions.html', text: 'Answer the questions' })
        ]));
        return;
      }
      if (!me.drawn) {
        content.appendChild(el('div', { class: 'card' }, [
          el('h2', { text: "You're all set, " + me.name + '!' }),
          el('p', { text: 'Your answers are saved. We are waiting for the organiser to run the draw; you will get an email and see your match here.' }),
          el('a', { class: 'btn secondary', href: 'questions.html', text: 'Edit my answers' })
        ]));
        return;
      }
      if (!me.match) {
        content.appendChild(el('div', { class: 'card' }, [el('p', { text: 'The draw happened, but you have no match. Ask the organiser.' })]));
        return;
      }

      content.appendChild(el('div', { class: 'card' }, [
        el('h2', { text: 'You are Secret Santa for…' }),
        el('div', { class: 'match', text: '🎁 ' + me.match.name }),
        answersList(me.match.answers)
      ]));

      content.appendChild(el('div', { class: 'card' }, [
        el('h2', { text: me.match.name + "'s wishlist" }),
        el('p', { class: 'muted', text: 'Ideas ' + me.match.name + ' shared for themselves.' }),
        noteList(me.match.wishes, null, 'Nothing here yet.')
      ]));

      content.appendChild(el('div', { class: 'card' }, [
        el('h2', { text: 'Your gift ideas for ' + me.match.name }),
        el('p', { class: 'muted', text: 'Private notes: links and comments only you can see.' }),
        noteList(me.match.ideas, del, 'No ideas yet.'),
        noteForm('idea', render)
      ]));

      content.appendChild(el('div', { class: 'card' }, [
        el('h2', { text: 'My wishlist' }),
        el('p', { class: 'muted', text: 'Add links or comments about presents you would like. Only your Secret Santa can see them.' }),
        noteList(me.wishes, del, 'Nothing yet.'),
        noteForm('wish', render)
      ]));
    }

    function del(id) {
      call('deleteNote', { id: id }).then(render).catch(function (e) { show(e.message); });
    }

    var msg = el('div', { id: 'msg' });
    content.parentNode.appendChild(msg);
    call('me').then(render).catch(function (e) { show(e.message); });
  }

  /* ---------- admin ---------- */
  function pageAdmin() {
    var pw = sessionStorage.getItem(AKEY);

    function adminCall(action, data) {
      return api(action, Object.assign({ adminPassword: pw }, data || {}));
    }

    function render(st) {
      $('login-card').classList.add('hidden');
      $('panel').classList.remove('hidden');
      $('logout').classList.remove('hidden');
      var answered = st.participants.filter(function (p) { return p.answered; }).length;
      $('summary').textContent = st.participants.length + ' registered, ' + answered + ' answered. Draw: ' + (st.drawn ? 'done ✅' : 'not run yet');

      var ul = $('people');
      clear(ul);
      st.participants.forEach(function (p) {
        var li = el('li', {}, [
          el('span', { text: p.name }),
          el('span', { class: p.answered ? 'status-ok' : 'status-wait', text: p.answered ? '✔ answered' : '⏳ waiting' })
        ]);
        if (!st.drawn) {
          li.appendChild(el('button', {
            class: 'secondary small', type: 'button', text: 'Remove',
            onclick: function () {
              if (confirm('Remove ' + p.name + '?')) adminCall('adminRemove', { name: p.name }).then(render).catch(function (e) { show(e.message); });
            }
          }));
        }
        ul.appendChild(li);
      });

      var actions = $('actions');
      clear(actions);
      var ready = st.participants.length >= 3 && answered === st.participants.length;
      if (!st.drawn) {
        var draw = el('button', { type: 'button', text: 'Run the draw 🎲' });
        draw.disabled = !ready;
        draw.addEventListener('click', function () {
          if (!confirm('Run the draw now? Nobody can join or edit answers afterwards.')) return;
          busy(draw, adminCall('adminDraw')).then(function (d) {
            refresh();
            show('Draw complete. Emails sent: ' + d.emails.sent + (d.emails.failed ? ', failed: ' + d.emails.failed : '') + '.', true);
          }).catch(function (e) { show(e.message); });
        });
        actions.appendChild(draw);
        if (!ready) actions.appendChild(el('p', { class: 'muted', text: 'Needs at least 3 people, and everyone must have answered.' }));
      } else {
        var resend = el('button', { type: 'button', class: 'secondary', text: 'Resend emails' });
        resend.addEventListener('click', function () {
          busy(resend, adminCall('adminResend')).then(function (d) {
            show('Emails sent: ' + d.emails.sent + (d.emails.failed ? ', failed: ' + d.emails.failed : '') + '.', true);
          }).catch(function (e) { show(e.message); });
        });
        var redo = el('button', { type: 'button', class: 'danger', text: 'Reset & redraw' });
        redo.addEventListener('click', function () {
          if (!confirm('This discards the current pairings and private gift ideas, then draws again. Continue?')) return;
          busy(redo, adminCall('adminReset').then(function () { return adminCall('adminDraw'); })).then(function (d) {
            refresh();
            show('Redrawn. Emails sent: ' + d.emails.sent + (d.emails.failed ? ', failed: ' + d.emails.failed : '') + '.', true);
          }).catch(function (e) { refresh(); show(e.message); });
        });
        var reset = el('button', { type: 'button', class: 'secondary', text: 'Reset only' });
        reset.addEventListener('click', function () {
          if (!confirm('Discard the current pairings (people can then join and edit again)?')) return;
          busy(reset, adminCall('adminReset')).then(function () { refresh(); show('Draw reset.', true); }).catch(function (e) { show(e.message); });
        });
        actions.appendChild(resend);
        actions.appendChild(redo);
        actions.appendChild(reset);
      }
    }

    function refresh() {
      return adminCall('adminStatus').then(render).catch(function (e) {
        sessionStorage.removeItem(AKEY);
        $('panel').classList.add('hidden');
        $('login-card').classList.remove('hidden');
        show(e.message);
      });
    }

    $('admin-form').addEventListener('submit', function (e) {
      e.preventDefault();
      pw = $('a-pw').value;
      sessionStorage.setItem(AKEY, pw);
      show('');
      busy(e.submitter || $('admin-form').querySelector('button'), refresh());
    });
    if (pw) refresh();
  }

  /* ---------- boot ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    banner();
    bindLogout();
    var page = document.body.dataset.page;
    ({ index: pageIndex, questions: pageQuestions, dashboard: pageDashboard, admin: pageAdmin })[page]();
  });
})();
