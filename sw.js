/* Toppform, tjenestearbeider for appen på Hjem-skjermen.
   Appsiden vises fra telefonens lager med en gang, og hentes på nytt fra nettet i bakgrunnen. Da åpner appen raskt også
   med svak forbindelse, og en ny versjon ligger klar neste gang. Appen varsler selv når en ny versjon er klar.
   Ved «Oppdater nå» (adressen har ?oppdater=) hentes siden fra nettet først, med lageret som reserve.
   Første gang, før noe er lagret, hentes siden fra nettet.
   Svar som ikke er Toppform (innloggingsside på et gjestenett, feilside hos verten) tas aldri i bruk.
   Går noe galt her, hentes svaret rett fra nettet, slik at appen aldri blir stående tom.
   Endres ikonene eller manifestet, økes tallet i LAGER. */
const LAGER = 'toppform-app-v3', SKRIFT = 'toppform-skrift-v1', MERKE = 'name="toppform-app"';
const SKALL = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const side = () => new Request('./');
const html = t => new Response(t, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

async function hentSide() {
  const r = await fetch(new Request('./', { cache: 'no-store' }));
  if (!r || !r.ok) throw new Error('svar');
  const t = await r.text();
  if (t.indexOf(MERKE) < 0) throw new Error('fremmed side');
  const c = await caches.open(LAGER); await c.put(side(), html(t));
  return html(t);
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(LAGER);
  await Promise.all(SKALL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  await hentSide().catch(() => {});
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.indexOf('toppform-') === 0 && k !== LAGER && k !== SKRIFT) await caches.delete(k);
  await self.clients.claim();
})()));

/* Arbeid som skal fortsette etter at svaret er gitt, meldes inn med waitUntil mens hendelsen behandles, ikke senere. */
const hold = (e, p) => { try { e.waitUntil(p.then(() => {}, () => {})); } catch (x) {} };
const tom = () => html('<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Toppform</title><body style="font:17px system-ui;padding:48px 24px;text-align:center">Toppform får ikke kontakt med nettet. Prøv igjen om litt.</body></html>');
async function visSide(nett, ny) {
  const c = await caches.open(LAGER), lagret = await c.match(side());
  if (!lagret) return nett.catch(tom);
  if (!ny) return lagret;                                                          // vanlig åpning: lageret med en gang
  return Promise.race([nett, new Promise((_, nei) => setTimeout(nei, 10000))]).catch(() => lagret); // «Oppdater nå»
}
/* Ikoner, manifest og skrifter: svar fra lageret med en gang, og frisk opp i bakgrunnen. */
async function fraLager(q, nett, navn) {
  const c = await caches.open(navn), lagret = await c.match(q);
  return lagret || nett;
}
const friskOpp = (q, navn) => fetch(q).then(r => { if (r && (r.ok || r.type === 'opaque')) { const kopi = r.clone(); caches.open(navn).then(c => c.put(q, kopi)).catch(() => {}); } return r; });
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET') return;
  const u = new URL(q.url);
  if (u.origin === self.location.origin) {
    if (/\/(version\.json|sw\.js)$/.test(u.pathname)) return;      // alltid fra nettet
    if (q.mode === 'navigate') { const nett = hentSide(); hold(e, nett); return e.respondWith(visSide(nett, u.searchParams.has('oppdater')).catch(() => fetch(q))); }
    const nett = friskOpp(q, LAGER); hold(e, nett); return e.respondWith(fraLager(q, nett, LAGER).catch(() => fetch(q)));
  }
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') { const nett = friskOpp(q, SKRIFT); hold(e, nett); e.respondWith(fraLager(q, nett, SKRIFT).catch(() => fetch(q))); }
});
