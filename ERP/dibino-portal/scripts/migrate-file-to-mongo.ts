import { closeMongoClient } from '../lib/mongo-client';
import { migrateFileToMongo, resolveMigrateDataDir } from '../lib/mongo-migration';

function usage(): void {
  console.error(`Usage: migrate-file-to-mongo [options]

Options:
  --dry-run           Print what would be migrated without writing
  --force             Overwrite Mongo workspace when content conflicts
  --no-transaction    Run writes sequentially (no MongoDB transaction); also set MONGO_TRANSACTIONS=false
  --data-dir <path>   Legacy data directory (default: MIGRATE_DATA_DIR or ./data)
  -h, --help          Show this help`);
}

function parseArgs(argv: string[]): {
  dryRun: boolean;
  force: boolean;
  noTransaction: boolean;
  dataDir?: string;
} {
  let dryRun = false;
  let force = false;
  let noTransaction = false;
  let dataDir: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--force') force = true;
    else if (arg === '--no-transaction') noTransaction = true;
    else if (arg === '--data-dir') {
      dataDir = argv[i + 1];
      if (!dataDir) throw new Error('--data-dir requires a path');
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      usage();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { dryRun, force, noTransaction, dataDir };
}

async function main(): Promise<void> {
  let exitCode = 0;
  try {
    const args = process.argv.slice(2);
    if (args.includes('-h') || args.includes('--help')) {
      usage();
      return;
    }
    const { dryRun, force, noTransaction, dataDir } = parseArgs(args);
    const resolvedDir = resolveMigrateDataDir(dataDir);
    const result = await migrateFileToMongo({
      dryRun,
      force,
      noTransaction,
      dataDir: resolvedDir,
    });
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