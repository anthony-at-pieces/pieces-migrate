import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'dist/cli/main.js');
const source = join(root, 'src/cli/main.ts');

/** Skip if built artifact already shipped (e.g. npm registry tarball). */
if (existsSync(entry)) {
    process.exit(0);
}

/** Skip if this is not a source checkout (nothing to compile). */
if (!existsSync(source)) {
    process.exit(0);
}

const result = spawnSync('npm', ['run', 'build'], {
    stdio: 'inherit',
    shell: true,
    cwd: root
});

process.exit(result.status ?? 1);
