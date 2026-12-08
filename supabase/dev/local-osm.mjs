// Γεμίζει τον ΤΟΠΙΚΟ πίνακα osm_places με μαγαζιά/parking/περιοχές Αθήνας & Θεσσαλονίκης από OpenStreetMap (αρχείο Geofabrik)
// (για npm run local:api:v1). Στην παραγωγή γεμίζει όλη η Ελλάδα από το GitHub Actions.
import { execSync } from 'node:child_process';

const status = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'inherit'] }).toString());
const env = { ...process.env, SUPABASE_URL: status.API_URL, SUPABASE_SERVICE_ROLE_KEY: status.SECRET_KEY };
const areas = {
  Αθήνα: '37.85,23.58,38.12,23.92',
  Θεσσαλονίκη: '40.54,22.84,40.70,23.06',
};
for (const [name, bbox] of Object.entries(areas)) {
  console.log(`\n=== ${name} ===`);
  // Το αρχείο της Geofabrik κατεβαίνει μία φορά (κρατιέται 20 ώρες)· ή: npm run local:osm -- --file <διαδρομή .osm.pbf>
  execSync(`npx tsx scripts/import-osm-places.ts --bbox ${bbox} ${process.argv.slice(2).join(' ')}`, { cwd: 'apps/api', env, stdio: 'inherit' });
}
