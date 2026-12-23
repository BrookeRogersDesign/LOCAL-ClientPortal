/* Sign-in, shared saving and images for the hub when it runs on its own site.
   Provides the same small interface the hub uses inside Claude, backed by Supabase. */
(() => {
const c = window.HUB_CONFIG;
if (window.claude?.use || !c?.url || !c?.key || !window.supabase) return;

const hash = new URLSearchParams(location.hash.slice(1));
const choosing = /^(recovery|invite)$/.test(hash.get('type') || ''), linkError = hash.get('error_description');
if (linkError) history.replaceState(null, '', location.pathname);
const sb = supabase.createClient(c.url, c.key, { auth: { flowType: 'implicit' } });
const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };
const $ = s => box.querySelector(s);

/* ---------- sign-in screen ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
#login{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:24px;border:0;background:var(--bg);color:var(--ink);overflow:auto}
#login[open]{display:grid;place-items:center}#login::backdrop{background:var(--bg)}
#login form{width:min(100%,400px);display:grid;gap:18px;padding:36px 32px;border-radius:18px;background:var(--panel)}
#login .logo{width:116px;fill:var(--ink);display:block;margin-bottom:10px}#login h1{font-size:30px}
#login label{display:grid;gap:7px;font-size:14px;color:var(--soft)}#login input{color:var(--ink)}
#login .txt,#signout{min-height:44px;text-decoration:underline;text-underline-offset:3px;font-size:14px;color:var(--soft)}
#login .txt{justify-self:center}#login p{font-size:15px;color:var(--soft)}#login p:empty{display:none}#login .bad{color:var(--err)}
#login button:disabled{opacity:.55}#signout{display:block;padding:0 14px}
@media(max-width:820px){#signout{position:absolute;right:16px;top:38px;padding:0;min-height:28px;z-index:3}}</style>`);
const box = document.createElement('dialog'); box.id = 'login'; box.setAttribute('aria-labelledby', 'login-h');
document.body.append(box);
let locked = false;
box.addEventListener('cancel', e => e.preventDefault());
box.addEventListener('close', () => locked && box.showModal());
const F = {
  email: '<label>Email<input id="l-email" type="email" autocomplete="username" required></label>',
  pass: '<label>Password<input id="l-pass" type="password" autocomplete="current-password" required></label>',
  fresh: '<label>New password (at least 10 characters)<input id="l-pass" type="password" autocomplete="new-password" minlength="10" required></label>'
};
const SCREENS = {
  in: ['sign in', '', F.email + F.pass, 'Sign in', 'Forgot or need to set a password?', 'reset'],
  reset: ['set a password', 'Enter your email and we’ll send you a link to choose a new password.', F.email, 'Send the link', 'Back to sign in', 'in'],
  fresh: ['choose a password', '', F.fresh, 'Save and open the hub', '', ''],
  none: ['no access yet', 'You’re signed in, but this login hasn’t been added to the hub. Ask Brooke to add you.', '', 'Try again', 'Use a different login', 'out'],
  down: ['can’t connect', 'We couldn’t reach the hub. Check your connection, then try again.', '', 'Try again', '', '']
};
/* Shows one screen and resolves when the person gets through it */
const ask = (which, note = '', bad = true) => new Promise(done => {
  const [h, p, fields, go, alt, to] = SCREENS[which], mail = $('#l-email')?.value || '';
  box.innerHTML = `<form><div>${document.querySelector('svg.logo')?.outerHTML || ''}</div><h1 id="login-h">${h}</h1><p>${p}</p>${fields}
    <p id="l-msg" role="status"></p><button class="pill" type="submit">${go}</button>${alt ? `<button class="txt" type="button">${alt}</button>` : ''}</form>`;
  const say = (t, isBad = true) => { $('#l-msg').textContent = t; $('#l-msg').className = isBad ? 'bad' : ''; };
  if ($('#l-email')) $('#l-email').value = mail;
  say(note, bad); locked = true; if (!box.open) box.showModal();
  (mail && $('#l-pass') || $('input') || $('button')).focus();
  if (alt) $('.txt').onclick = async () => {
    if (to == 'out') { quiet = true; await sb.auth.signOut({ scope: 'local' }); quiet = false; done(ask('in')); } else done(ask(to));
  };
  $('form').onsubmit = async e => {
    e.preventDefault(); const b = $('.pill'); if (b.disabled) return; b.disabled = true; say('');
    const email = $('#l-email')?.value.trim(), password = $('#l-pass')?.value;
    try {
      if (which == 'in') {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) return say(error.code == 'invalid_credentials' ? 'That email and password don’t match.' : error.status == 429 ? 'Too many tries. Wait a minute, then try again.' : error.status ? error.message : 'We couldn’t reach the hub. Check your connection.');
      } else if (which == 'reset') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) return say(error.status == 429 ? 'Too many emails sent. Wait an hour, then try again.' : 'We couldn’t send that. Please try again.');
        return say('If that email has a login, a link is on its way. Open it to choose a password.', false);
      } else if (which == 'fresh') {
        const { error } = await sb.auth.updateUser({ password });
        if (error) return say(error.message);
      }
      done();
    } finally { b.disabled = false; }
  };
});
const unlock = () => { locked = false; box.close(); box.innerHTML = ''; };

/* ---------- shared data ---------- */
let me = null, last = null, stamp = '', writes = 0, loading = null, again = false, quiet = false;
const subs = {}, images = (() => { try { return JSON.parse(localStorage.hubImages) || {}; } catch { return {}; } })();
const WEEK = 604800;
window.hubImage = id => images[id]?.[0];
const sign = async docs => {
  const soon = Date.now() + 2 * 864e5, want = [...new Set(Object.values(docs).flatMap(d => Array.isArray(d.images) ? d.images : []))].filter(i => typeof i == 'string' && !(images[i]?.[1] > soon));
  if (!want.length) return;
  const { data } = await sb.storage.from('hub').createSignedUrls(want, WEEK);
  for (const r of data || []) if (r.signedUrl) images[r.path] = [r.signedUrl, Date.now() + WEEK * 1000];
  try { localStorage.hubImages = JSON.stringify(images); } catch {}
};
const deliver = () => { for (const col in subs) subs[col]({ metadata: { fromCache: false },
  docs: Object.entries(last.docs).filter(([p]) => p.startsWith(col + '/')).map(([p, d]) => ({ id: p.slice(col.length + 1), data: () => d })) }); };
/* Reads everything; a read that overlapped a save is thrown away and repeated */
const load = async () => { for (;;) { const w = writes, r = await rpc('hub_load'); if (w != writes) continue; if (r.member) { await sign(r.docs); if (w != writes) continue; last = r; stamp = r.stamp; } return r; } };
const refresh = async force => {
  if (!last || locked) return; if (loading) { again ||= force; return; }
  loading = (async () => { try { if (force || await rpc('hub_stamp') !== stamp) { const r = await load(); r.member ? deliver() : location.reload(); } } catch {} })();
  await loading; loading = null; if (again) { again = false; refresh(true); }
};
setInterval(() => document.hidden || refresh(), 8000);
document.addEventListener('visibilitychange', () => document.hidden || refresh()); addEventListener('online', () => refresh());
const write = async (fn, args) => { writes++; try { return await rpc(fn, args); }
  catch (e) { if (/^(P0002|42501|23514)$/.test(e.code)) e = Object.assign(new Error(e.message), { code: 'invalid_argument' }); throw e; } finally { writes++; refresh(true); } };
const doc = path => ({ id: path.split('/')[1],
  get: async () => ({ exists: path in last.docs }),
  set: d => write('hub_save', { p_path: path, p_data: d, p_new: true }),
  update: d => write('hub_save', { p_path: path, p_data: d, p_new: false }),
  delete: () => write('hub_delete', { p_path: path }) });
const db = { doc, collection: col => ({ doc: () => doc(col + '/' + crypto.randomUUID()), onSnapshot: cb => { subs[col] = cb; setTimeout(deliver); } }) };
const assets = { upload: async f => {
  const id = crypto.randomUUID() + '.' + (f.type.split('/')[1] || 'img').replace(/\W.*/, ''), s = sb.storage.from('hub');
  const { error } = await s.upload(id, f, { contentType: f.type, cacheControl: '31536000' });
  if (error) throw new Error(/size|large/i.test(error.message) ? 'That image is too large. Use one under 20 MB.' : /mime/i.test(error.message) ? 'Only image files can be added.' : 'That image couldn’t be uploaded. Please try again.');
  await sign({ x: { images: [id] } }); return { id, url: images[id]?.[0] || '' }; } };
const user = { id: async () => me, can: async () => true, profiles: async list => Object.fromEntries(list.map(i => [i, { name: last.people[i] || '' }])) };

/* ---------- start ---------- */
const enter = async () => {
  if (choosing && !last && (await sb.auth.getSession()).data.session) await ask('fresh');
  else if (linkError) await ask('in', 'That link has expired or was already used. Ask for a new one below.');
  for (;;) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { await ask('in'); continue; }
    if (me && me != session.user.id) { location.reload(); return new Promise(() => {}); }
    let r; try { r = await load(); } catch (e) { if (e.code == 'PGRST301' || e.code == 'PGRST303') { quiet = true; await sb.auth.signOut({ scope: 'local' }); quiet = false; } else await ask('down'); continue; }
    if (!r.member) { await ask('none'); continue; }
    me = session.user.id; unlock(); return;
  }
};
sb.auth.onAuthStateChange(ev => { if (ev == 'SIGNED_OUT' && !quiet && me && !locked) setTimeout(() => enter().then(deliver)); });
const ready = enter().then(() => {
  const b = Object.assign(document.createElement('button'), { id: 'signout', textContent: 'Sign out' }), s = document.getElementById('sync');
  s.after(b);
  b.onclick = async () => {
    b.disabled = true; dispatchEvent(new Event('pagehide'));
    for (let i = 0; i < 25 && s.textContent == 'Saving…'; i++) await new Promise(r => setTimeout(r, 200));
    if (/Saving|Not saved/.test(s.textContent) && !confirm('Some changes haven’t been saved yet. Sign out anyway?')) { b.disabled = false; return; }
    quiet = true; delete localStorage.hubImages; await sb.auth.signOut({ scope: 'local' }); location.replace(location.pathname);
  };
});
window.claude = { use: async what => { await ready; return { db, assets, user }[what] || null; } };
})();
