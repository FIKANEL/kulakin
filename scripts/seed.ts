// CLI: npm run db:seed — resets the database to the demo state.
import { db } from "../src/db";
import { seedDemoData } from "../src/db/seed";

seedDemoData(db)
  .then((r) => {
    console.log("Seeded:", r);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
