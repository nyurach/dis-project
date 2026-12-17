/** Runs the replicator once by hand:  npm run db:replicate   (the backend does it every 5 seconds). */
import { closeAllPools, getCatalogueChecksums, replicateCatalogue } from '../src/index.js';

async function main() {
  const { copied, problems } = await replicateCatalogue();
  console.log(`${copied} change(s) copied`);
  for (const p of problems) console.log(`delayed: ${p.source} -> ${p.target}: ${p.reason}`);
  console.log('Catalogue checksum per region:', await getCatalogueChecksums());
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => closeAllPools());
