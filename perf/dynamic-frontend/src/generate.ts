/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { argString, readInteger, takeArgs } from './args';
import { manifestPath, pluginsDir } from './paths';
import {
  createPluginSpecs,
  loadDependencyVersions,
  manifestFromSpecs,
  pluginFiles,
} from './plugins';

const usage = `
Usage: yarn perf:dynamic:generate [options]

Write frontend plugins for dynamic-loading performance runs.

Options:
  --count <n>         Number of plugins to write (default: 100)
  --heavy <n>         How many of those plugins carry a large lazy module
                      (default: 0). The first n plugins are the heavy ones.
  --heavy-bytes <n>   Size of each heavy plugin's payload module
                      (default: 65536)
  -h, --help          Show this help

The plugins directory is replaced on every run. Bundle output is left in place
until yarn perf:dynamic:bundle.
`;

async function main(): Promise<void> {
  const values = takeArgs(usage, {
    count: { type: 'string' },
    heavy: { type: 'string' },
    'heavy-bytes': { type: 'string' },
  });

  const count = readInteger('count', argString(values, 'count'), 100);
  const heavy = readInteger('heavy', argString(values, 'heavy'), 0);
  const heavyBytes = readInteger(
    'heavy-bytes',
    argString(values, 'heavy-bytes'),
    65_536,
  );

  if (heavy > count) {
    throw new Error(
      `--heavy (${heavy}) cannot be greater than --count (${count})`,
    );
  }
  if (heavy > 0 && heavyBytes < 1) {
    throw new Error('--heavy-bytes must be at least 1 when --heavy is set');
  }

  const specs = createPluginSpecs(count, heavy, heavyBytes);
  const versions = await loadDependencyVersions();
  await fs.rm(pluginsDir, { recursive: true, force: true });
  await fs.mkdir(pluginsDir, { recursive: true });

  for (const spec of specs) {
    const directory = path.join(pluginsDir, spec.directoryName);
    const files = pluginFiles(spec, versions);
    await Promise.all(
      Object.keys(files).map(async relativePath => {
        const target = path.join(directory, relativePath);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, files[relativePath]);
      }),
    );
  }

  await fs.writeFile(
    manifestPath,
    `${JSON.stringify(manifestFromSpecs(specs, heavyBytes), null, 2)}\n`,
  );

  console.log(
    `Wrote ${specs.length} plugins (${heavy} heavy) to ${pluginsDir}`,
  );
  console.log('Next: yarn perf:dynamic:bundle');
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
