import { closeMongoClient } from '../lib/mongo-client';
import { migrateFileToMongo } from '../lib/mongo-migration';

function usage(): void {
  console.error('Usage: migrate-file-to-mongo [--dry-run] [--force]');
}

async function main(): Promise<void> {
  let exitCode = 0;
  try {
    const args = process.argv.slice(2);
    if (args.includes('-h') || args.includes('--help')) {
      usage();
      return;
    }
    const dryRun = args.includes('--dry-run');
    const force = args.includes('--force');
    const result = await migrateFileToMongo({ dryRun, force });
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'refused') exitCode = 1;
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error);
    exitCode = 1;
  } finally {
    await closeMongoClient();
    process.exit(exitCode);
  }
}

void main();