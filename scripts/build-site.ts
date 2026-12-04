/**
 * Δημόσιος ιστότοπος (GitHub Pages, δωρεάν): αρχική, πολιτική απορρήτου, όροι, διαγραφή λογαριασμού.
 * Τα κείμενα έρχονται από την ΙΔΙΑ πηγή με την εφαρμογή (apps/mobile/src/legal/content.ts).
 * Η web έκδοση της εφαρμογής μπαίνει στο site/app από το workflow (.github/workflows/site.yml).
 *
 *   SITE_BASE=/centimeet npx tsx scripts/build-site.ts   →  site/
 *
 * URLs για το Play Console:  …/privacy/  ·  …/delete-account/
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_INFO, LEGAL_DOCS, type LegalDoc } from '../apps/mobile/src/legal/content';

const root = join(import.meta.dirname, '..');
const out = join(root, 'site');
const base = (process.env.SITE_BASE ?? '').replace(/\/$/, '');
const { name, contactEmail } = APP_INFO;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page(title: string, body: string, description: string): string {
  return `<!doctype html>
<html lang="el">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${name}</title>
<meta name="description" content="${esc(description)}">
<meta name="referrer" content="no-referrer">
<link rel="icon" type="image/png" href="${base}/icon.png">
<style>
  :root { --bg:#fbfbfb; --card:#fff; --text:#1B1B1F; --muted:#6B6B76; --primary:#1c83b7; --border:#e6e6ea; }
  @media (prefers-color-scheme: dark) { :root { --bg:#121214; --card:#1E1E22; --text:#ECECEF; --muted:#9A9AA6; --primary:#4fb0e3; --border:#2c2c31; } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 16px 64px; }
  header { display:flex; align-items:center; gap:10px; margin-bottom: 24px; }
  header a { color:var(--text); text-decoration:none; font-weight:700; font-size:20px; display:flex; align-items:center; gap:10px; }
  header img { width:36px; height:36px; border-radius:9px; }
  h1 { font-size: 30px; line-height:1.2; margin: 8px 0 16px; }
  h2 { font-size: 19px; margin: 28px 0 8px; }
  p, li { color: var(--text); }
  .muted { color: var(--muted); }
  a { color: var(--primary); }
  .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:18px 20px; margin:16px 0; }
  .card > :first-child { margin-top: 0; }
  .btn { display:inline-block; background:var(--primary); color:#fff; text-decoration:none; font-weight:600; padding:12px 20px; border-radius:12px; margin: 6px 8px 6px 0; }
  .btn.secondary { background:transparent; color:var(--primary); border:1px solid var(--primary); }
  nav.links { display:flex; flex-wrap:wrap; gap:16px; margin-top:40px; padding-top:16px; border-top:1px solid var(--border); font-size:14px; }
  ol li { margin-bottom: 6px; }
</style>
</head>
<body>
<main>
<header><a href="${base}/"><img src="${base}/icon.png" alt="">${name}</a></header>
${body}
<nav class="links">
  <a href="${base}/">Αρχική</a>
  <a href="${base}/privacy/">Πολιτική απορρήτου</a>
  <a href="${base}/terms/">Όροι χρήσης</a>
  <a href="${base}/delete-account/">Διαγραφή λογαριασμού</a>
  <span class="muted">Δεδομένα χάρτη © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></span>
</nav>
</main>
</body>
</html>
`;
}

const legalBody = (d: LegalDoc) =>
  `<h1>${esc(d.title)}</h1>\n` + d.sections.map((s) => `<h2>${esc(s.h)}</h2>\n${s.p.map((p) => `<p>${esc(p)}</p>`).join('\n')}`).join('\n');

function write(path: string, html: string) {
  const dir = join(out, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html, 'utf8');
  console.log(`✓ site/${path ? `${path}/` : ''}index.html`);
}

mkdirSync(out, { recursive: true });
copyFileSync(join(root, 'apps/mobile/assets/icon.png'), join(out, 'icon.png'));

write(
  '',
  page(
    'Το δίκαιο σημείο συνάντησης',
    `<h1>Βρείτε το δίκαιο σημείο συνάντησης για την παρέα 📍</h1>
<p>Το ${name} βρίσκει πού να βρεθείτε ώστε κανείς να μη χρειαστεί να διασχίσει όλη την πόλη: κάθε φίλος δηλώνει από πού ξεκινά και με τι μέσο, και η εφαρμογή προτείνει περιοχές και μαγαζιά που είναι δίκαια για όλους.</p>
<div class="card">
  <p><strong>Καφές, φαγητό, ποτό, σινεμά, θέατρο</strong> — προσκλήσεις σε φίλους, δήλωση αφετηρίας, προτάσεις μαγαζιών, συνομιλία της παρέας και διαδρομή για τον καθένα.</p>
</div>
<a class="btn" href="${base}/app/">Άνοιγμα στον browser</a>
<p class="muted">Σύντομα στο Google Play.</p>`,
    `${name}: βρείτε το δίκαιο σημείο συνάντησης για την παρέα.`,
  ),
);
write('privacy', page(LEGAL_DOCS.privacy.title, legalBody(LEGAL_DOCS.privacy), `Πολιτική απορρήτου του ${name}.`));
write('terms', page(LEGAL_DOCS.terms.title, legalBody(LEGAL_DOCS.terms), `Όροι χρήσης του ${name}.`));
write(
  'delete-account',
  page(
    'Διαγραφή λογαριασμού',
    `<h1>Διαγραφή λογαριασμού ${name}</h1>
<p>Μπορείς να διαγράψεις οριστικά τον λογαριασμό σου και τα δεδομένα σου με έναν από τους παρακάτω τρόπους.</p>
<div class="card">
<h2>1. Μέσα από την εφαρμογή</h2>
<ol><li>Άνοιξε το ${name} και συνδέσου.</li><li>Πήγαινε στο <strong>Προφίλ</strong>.</li><li>Πάτα <strong>Διαγραφή λογαριασμού</strong> και επιβεβαίωσε.</li></ol>
<h2>2. Από τον browser</h2>
<p>Αν δεν έχεις πια την εφαρμογή: <a href="${base}/app/profile">σύνδεση στη web έκδοση</a> → Προφίλ → Διαγραφή λογαριασμού.</p>
<h2>3. Με email</h2>
<p>Στείλε email από τη διεύθυνση του λογαριασμού σου στο <a href="mailto:${esc(contactEmail)}?subject=${encodeURIComponent(`Διαγραφή λογαριασμού ${name}`)}">${esc(contactEmail)}</a> με θέμα «Διαγραφή λογαριασμού». Ολοκληρώνεται μέσα σε 30 ημέρες.</p>
</div>
<h2>Τι διαγράφεται</h2>
<p>Οριστικά και αμέσως (τρόποι 1 και 2): το προφίλ σου, οι φίλοι και οι ομάδες σου, οι αφετηρίες και οι αποθηκευμένες διευθύνσεις, οι συμμετοχές σου σε εξόδους, οι έξοδοι που οργάνωσες, τα μηνύματα που έστειλες και τα tokens ειδοποιήσεων.</p>
<h2>Τι κρατάμε</h2>
<p>Τίποτα: δεν κρατάμε αντίγραφα των δεδομένων σου μετά τη διαγραφή. Διαγράφονται επίσης οι αναφορές που έκανες ή που αφορούσαν εσένα.</p>`,
    `Πώς διαγράφεις τον λογαριασμό σου στο ${name}.`,
  ),
);
// Άγνωστες διευθύνσεις → η web εφαρμογή (το workflow αντικαθιστά με το index.html της)
writeFileSync(join(out, '.nojekyll'), '');
console.log(`\nΈτοιμο: ${out}`);
