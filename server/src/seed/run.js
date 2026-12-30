import { connectDB, disconnectDB } from '../db.js';
import { seed } from './seed.js';

await connectDB();
await seed({ reset: true });
await disconnectDB();
process.exit(0);
