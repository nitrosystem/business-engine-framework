// Runs every *.test.mjs in this folder, one process each, and fails if any suite fails.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
let failed = 0;

for (const file of readdirSync(dir).filter(f => f.endsWith('.test.mjs')).sort()) {
    const result = spawnSync(process.execPath, [join(dir, file)], { encoding: 'utf8' });
    const summary = (result.stdout.match(/\d+ passed, \d+ failed/) || ['(no summary)'])[0];
    console.log(`${result.status === 0 ? 'ok  ' : 'FAIL'} ${file.padEnd(22)} ${summary}`);
    if (result.status !== 0) {
        failed++;
        console.log(result.stdout.split('\n').filter(l => /FAIL|Error/.test(l)).join('\n') + result.stderr);
    }
}

process.exit(failed ? 1 : 0);
