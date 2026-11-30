import path from 'node:path';

/** پوشهٔ دادهٔ دائمی (در Docker باید volume باشد). */
export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), 'data');
}
