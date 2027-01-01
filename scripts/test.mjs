import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const directory = await mkdtemp(join(tmpdir(), 'cocktail-cabinet-tests-'));
try {
	const suites = [
		'core.test',
		'cabinet-store.test',
		'stock.test',
		'stock-edit.test',
		'purchase.test',
		'rename.test',
		'note-edit.test',
		'recipe-import.test',
		'agent-cli.test',
		'written-as.test',
		'web-recipe.test',
		'inert.test',
		'recipe-draft.test',
		'logging.test',
		'log-details.test',
		'split-parts.test',
		'subtypes.test',
		'substitutes.test',
		'availability.test',
		'catalog-sync.test',
		'alcohol-estimate.test',
		'one-off.test',
		'unlinked-lines.test',
		'link-text.test',
		'tidy-recipe.test',
		'scaled-amount.test',
		'hierarchy.test',
		'logging-store.test',
		'vault-install.test',
	];
	await build({
		entryPoints: suites.map((suite) => `tests/${suite}.ts`),
		outdir: directory,
		outExtension: { '.js': '.mjs' },
		bundle: true,
		platform: 'node',
		format: 'esm',
		target: 'node20',
		alias: { obsidian: resolve('tests/obsidian-stub.ts') },
		banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
	});
	// Under a git hook, GIT_DIR and friends point at this repository. No test runs git now; clearing them
	// keeps any future one on its own temporary repository, and HK=0 skips the user's global hk hooks there.
	const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
	const result = spawnSync(process.execPath, ['--test', ...suites.map((suite) => join(directory, `${suite}.mjs`))], {
		stdio: 'inherit',
		env: { ...env, HK: '0' },
	});
	process.exitCode = result.status ?? 1;
} finally {
	await rm(directory, { recursive: true, force: true });
}
