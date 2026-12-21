/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { swSource } from './src/pwa/serviceWorker';

/** Every file under `dir`, as forward-slash paths relative to it. */
function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p, root) : [relative(root, p).replace(/\\/g, '/')];
  });
}

/**
 * After a production build, writes dist/sw.js precaching every file of that build.
 * The cache version is a hash of all file contents, so any change ships a new worker.
 */
export function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'browserboard-sw',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = listFiles(outDir)
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
        .sort();
      if (!files.includes('index.html')) return;
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      writeFileSync(join(outDir, 'sw.js'), swSource(files, hash.digest('hex').slice(0, 12)));
    },
  };
}
