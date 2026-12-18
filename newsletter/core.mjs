// Local reference model only: no HTTP, persistence, network, or production secrets.
import { randomBytes, randomUUID, createHash } from 'node:crypto';
export const CATEGORIES = ['recipes', 'anecdotes', 'articles'];
export const CONSENT = Object.freeze({ id: 'newsletter-draft-v1', text: 'Ja tak, jeg vil modtage KetoKlars nyhedsbrev pr. e-mail med de indholdstyper, jeg har valgt. Jeg kan altid ændre mine valg eller afmelde mig.' });
const DAY = 86400000;
const hash = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const origin = 'https://ketoklar.dk';
const validToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
function emailKey(value) {
  if (typeof value !== 'string') throw Error('Invalid email');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw Error('Invalid email');
  return email;
}
function preferences(values) {
  if (!Array.isArray(values) || !values.length || values.some(x => !CATEGORIES.includes(x))) throw Error('Choose categories');
  return CATEGORIES.filter(x => values.includes(x));
}
function dateMs(value) {
  if (typeof value !== 'string') return NaN;
  return Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value.replace(' ', 'T') + 'Z' : value);
}
export function selectContent(rows, from, until) {
  if (!Number.isFinite(from) || !Number.isFinite(until) || from >= until) throw Error('Invalid period');
  const seen = new Set();
  return rows.flatMap(r => {
    const group = r.kind === 'recipe' && ['morgen','frokost','aften','laekkerier'].includes(r.category) ? 'recipes' : r.kind === 'article' && r.category === 'anekdote' ? 'anecdotes' : r.kind === 'article' && ['videnskab','livsstil'].includes(r.category) ? 'articles' : null;
    const date = dateMs(r.published_at);
    if (!group || r.status !== 'godkendt' || !(date >= from && date < until) || typeof r.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug) || typeof r.title !== 'string' || !r.title.trim()) return [];
    const url = origin + (group === 'recipes' ? '/opskrifter/' : '/artikler/') + r.slug;
    return [{group, url, title:r.title, excerpt:typeof r.excerpt === 'string' ? r.excerpt : '', date}];
  }).sort((a,b) => b.date-a.date || a.url.localeCompare(b.url)).filter(r => !seen.has(r.url) && seen.add(r.url));
}
export function renderDigest(items, unsubscribe, manage) {
  const labels = {recipes:'Opskrifter',anecdotes:'Anekdoter',articles:'Artikler'};
  const safeLink = url => { const u = new URL(url); if (u.origin !== origin || u.username || u.password) throw Error('Invalid link'); return esc(u.href); };
  const blocks = CATEGORIES.flatMap(c => {
    const rows = items.filter(x => x.group === c);
    return rows.length ? ['<h2>'+labels[c]+'</h2>'+rows.map(r => '<h3><a href="'+safeLink(r.url)+'">'+esc(r.title)+'</a></h3><p>'+esc(r.excerpt)+'</p>').join('')] : [];
  });
  return {subject:'Ugens KetoKlar', html:'<!doctype html><html lang="da"><meta charset="utf-8"><body style="font-family:Arial,sans-serif;color:#143f2d;background:#fff"><main style="max-width:600px;margin:auto;padding:20px"><h1>KetoKlar · Ugens inspiration</h1>'+blocks.join('')+'<hr><p><a href="'+safeLink(manage)+'">Ændr præferencer</a> · <a href="'+safeLink(unsubscribe)+'">Afmeld nyhedsbrev</a></p></main></body></html>', text:'Ugens KetoKlar\n\n'+items.map(r => labels[r.group]+': '+r.title+'\n'+r.excerpt+'\n'+r.url).join('\n\n')+'\n\nÆndr præferencer: '+manage+'\nAfmeld: '+unsubscribe, headers:{'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}};
}
export class MockMail {
  accepted = new Map();
  failAfterAccept = false;
  send(key, message) {
    if (!this.accepted.has(key)) this.accepted.set(key, structuredClone(message));
    if (this.failAfterAccept) { this.failAfterAccept = false; throw Error('Ambiguous acceptance'); }
    return 'mock:'+key;
  }
  lookup(key) { return this.accepted.has(key) ? 'mock:'+key : null; }
}
export class Newsletter {
  #subscribers = new Map(); #tokens = new Map(); #issues = new Map(); #deliveries = new Map(); #events = [];
  constructor(mail = new MockMail(), now = Date.now) { this.mail = mail; this.now = now; }
  #record(s, action, source) { this.#events.push({subscriber:s.id, version:CONSENT.id, action, source, at:this.now(), choices:[...s.choices]}); }
  #issueToken(s, purpose, ttl, pending) {
    const raw = token(); this.#tokens.set(hash(raw), {subscriber:s.id, generation:s.generation, purpose, expires:ttl === null ? Infinity : this.now()+ttl, used:false, pending}); return raw;
  }
  #read(raw, purpose) {
    if (!validToken(raw)) return null;
    const t = this.#tokens.get(hash(raw));
    if (!t || t.used || t.purpose !== purpose || t.expires <= this.now()) return null;
    const s = [...this.#subscribers.values()].find(x => x.id === t.subscriber);
    return s && s.generation === t.generation ? {t,s} : null;
  }
  #mailToken(s, purpose, raw) { this.mail.send(randomUUID(), {to:s.email, kind:purpose, token:raw}); }
  signup({email, choices, consent, version}) {
    email = emailKey(email); choices = preferences(choices);
    if (consent !== true || version !== CONSENT.id) throw Error('Explicit consent required');
    let s = this.#subscribers.get(email);
    if (s && ['active','suppressed'].includes(s.status)) return {ok:true};
    if (s && s.status === 'pending' && s.pendingUntil > this.now()) return {ok:true};
    if (!s) { s = {id:randomUUID(),email,generation:0,status:'pending',choices:[],confirmed:false}; this.#subscribers.set(email,s); }
    s.status='pending'; s.generation++; s.choices=choices; s.confirmed=false; s.pendingUntil=this.now()+DAY;
    const raw=this.#issueToken(s,'confirm',DAY,[...choices]); this.#record(s,'requested','signup'); this.#mailToken(s,'confirm',raw); return {ok:true};
  }
  confirm(raw) {
    const x=this.#read(raw,'confirm'); if (!x || x.s.status !== 'pending') return false;
    x.t.used=true; x.s.status='active'; x.s.confirmed=true; x.s.choices=[...x.t.pending]; this.#record(x.s,'granted','confirmation'); return true;
  }
  requestManage(email) {
    const s=this.#subscribers.get(emailKey(email));
    if (s?.status==='active') this.#mailToken(s,'manage',this.#issueToken(s,'manage',15*60*1000));
    return {ok:true};
  }
  manage(raw, choices) {
    const x=this.#read(raw,'manage'); if (!x || x.s.status!=='active') return false;
    const next=preferences(choices); x.t.used=true; x.s.choices=next; this.#record(x.s,'granted','preferences'); return true;
  }
  #stop(s, status, source) { s.status=status; s.confirmed=false; s.generation++; this.#record(s,'withdrawn',source); }
  unsubscribe(raw) { const x=this.#read(raw,'unsubscribe'); if (!x || x.s.status!=='active') return false; this.#stop(x.s,'unsubscribed','unsubscribe'); return true; }
  suppress(email) { const s=this.#subscribers.get(emailKey(email)); if (s && s.status!=='suppressed') this.#stop(s,'suppressed','provider'); }
  state(email) { const s=this.#subscribers.get(emailKey(email)); return s ? structuredClone(s) : null; }
  events() { return structuredClone(this.#events); }
  createIssue(id, rows, from, until) {
    if (typeof id!=='string' || !id || this.#issues.has(id) || until>this.now()) throw Error('Invalid or duplicate issue');
    this.#issues.set(id,{items:selectContent(rows,from,until),approved:false});
  }
  approve(id) { const i=this.#issues.get(id); if (!i) throw Error('Unknown issue'); i.approved=true; }
  dispatch(id,email) {
    const i=this.#issues.get(id); if (!i?.approved) throw Error('Issue not approved');
    const s=this.#subscribers.get(emailKey(email)); if (!s || s.status!=='active' || !s.confirmed) return 'skipped';
    const key=JSON.stringify([id,s.id]); const prior=this.#deliveries.get(key); if(prior) return prior;
    const items=i.items.filter(x=>s.choices.includes(x.group)); if (!items.length) return 'skipped';
    const unsub=origin+'/nyhedsbrev/afmeld?token='+this.#issueToken(s,'unsubscribe',null);
    const manage=origin+'/nyhedsbrev/praeferencer';
    const msg=renderDigest(items,unsub,manage); this.#deliveries.set(key,'sending');
    try { this.mail.send(key,{...msg,to:s.email,kind:'digest'}); this.#deliveries.set(key,'accepted'); return 'accepted'; }
    catch { this.#deliveries.set(key,'unknown'); return 'unknown'; }
  }
  reconcile(id,email) { const s=this.#subscribers.get(emailKey(email)); if (!s) return null; const key=JSON.stringify([id,s.id]); if(this.#deliveries.get(key)==='unknown' && this.mail.lookup(key)) this.#deliveries.set(key,'accepted'); return this.#deliveries.get(key) ?? null; }
}
