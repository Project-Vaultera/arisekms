import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

// `file-type` detection, run in a plain `node` child process.
//
// The package is ESM-only and its bare name is not resolvable through Jest's
// resolver, while Jest here loads ESM only with `vm.SyntheticModule`, which
// needs a flag that the unit and e2e runners do not pass. A child process has
// none of those problems and gives real magic-byte detection everywhere. The
// entry is passed as a resolved path, because the package has no `main`.
const ENTRY = join(dirname(require.resolve('file-type/core')), 'index.js');

const SCRIPT = `
  const { readFile } = await import('fs/promises');
  try {
    const { fileTypeFromBuffer } = await import(process.argv[1]);
    const type = await fileTypeFromBuffer(await readFile(process.argv[2]));
    process.stdout.write(JSON.stringify({ mime: type === undefined ? null : type.mime }));
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: String(error && error.message) }));
  }
`;

/** MIME type of the buffer's magic bytes, or undefined if nothing is detected. */
export function detectFileType(buffer: Buffer): Promise<string | undefined> {
  const file = join(tmpdir(), `arise-upload-${randomUUID()}`);
  writeFileSync(file, buffer);

  const run = new Promise<string>((resolve, reject) => {
    execFile(
      process.execPath,
      ['--input-type=module', '-e', SCRIPT, ENTRY, file],
      { timeout: 10_000 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });

  return run
    .then((stdout) => {
      const { mime, error } = JSON.parse(stdout) as { mime?: string | null; error?: string };
      if (error) throw new Error(error);
      return mime ?? undefined;
    })
    .finally(() => rmSync(file, { force: true }));
}

// Never throws: an unavailable detector just means "undetected".
export async function tryDetectFileType(buffer: Buffer): Promise<string | undefined> {
  try {
    return await detectFileType(buffer);
  } catch {
    return undefined;
  }
}