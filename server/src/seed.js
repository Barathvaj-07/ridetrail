import 'dotenv/config';
import { initDatabase } from './db.js';

async function runSeed() {
  const mode = await initDatabase();
  console.log(`RideTrail database seeded successfully using ${mode} storage.`);
  console.log('Demo credentials: rider@ridetrail.app / RideTrail2026!');
  process.exit(0);
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
