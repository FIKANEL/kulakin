// CLI: npm run db:seed. Development only: empties the whole database, then creates one demo store.
import { db } from "../src/db";
import { wipeAndSeed } from "../src/db/seed";

wipeAndSeed(db)
  .then((r) => {
    console.log("Seeded:", r);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
