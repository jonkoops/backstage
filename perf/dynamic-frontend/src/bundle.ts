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

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  argBoolean,
  argString,
  argStrings,
  readInteger,
  takeArgs,
} from './args';
import { cliBin, distDir, pluginsDir } from './paths';

const usage = `
Usage: yarn perf:dynamic:bundle [options]

Bundle every generated plugin with this checkout's backstage-cli.

Options:
  --concurrency <n>   Parallel bundle processes (default: 4)
  --only <name>       Bundle one plugin. Repeat for several. Matches the
                      directory name, plugin id, or package name. Keeps
                      existing bundles for plugins that are not selected.
  --no-build          Pass --no-build through to package bundle
  --verbose           Stream each bundle's output instead of printing it
                      only when that bundle fails
  -h, --help          Show this help

Output is written to perf/dynamic-frontend/dist. A full run replaces that
directory. --only updates the selected bundles in place.
`;

type PluginPackage = {
  directory: string;
  directoryName: string;
  name: string;
  pluginId: string;
};

async function listPlugins(): Promise<PluginPackage[]> {
  let entries;
  try {
    entries = await fs.readdir(pluginsDir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(
        `No plugins found at ${pluginsDir}. Run yarn perf:dynamic:generate first.`,
      );
    }
    throw error;
  }

  const plugins: PluginPackage[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const directory = path.join(pluginsDir, entry.name);
    const packageJsonPath = path.join(directory, 'package.json');
    let packageJson: {
      name?: string;
      backstage?: { role?: string; pluginId?: string };
    };
    try {
      packageJson = JSON.parse(await fs.readFile(packageJsonPath, 'utf8'));
    } catch {
      continue;
    }
    if (
      packageJson.backstage?.role !== 'frontend-plugin' ||
      !packageJson.name
    ) {
      continue;
    }
    plugins.push({
      directory,
      directoryName: entry.name,
      name: packageJson.name,
      pluginId: packageJson.backstage.pluginId ?? entry.name,
    });
  }

  plugins.sort((left, right) =>
    left.directoryName.localeCompare(right.directoryName),
  );
  if (plugins.length === 0) {
    throw new Error(
      `No frontend plugins found in ${pluginsDir}. Run yarn perf:dynamic:generate first.`,
    );
  }
  return plugins;
}

function selectPlugins(
  plugins: PluginPackage[],
  only: string[],
): PluginPackage[] {
  if (only.length === 0) {
    return plugins;
  }
  const wanted = new Set(only);
  const selected = plugins.filter(plugin =>
    [plugin.directoryName, plugin.pluginId, plugin.name].some(name =>
      wanted.has(name),
    ),
  );
  const matched = new Set(
    selected.flatMap(plugin => [
      plugin.directoryName,
      plugin.pluginId,
      plugin.name,
    ]),
  );
  const missing = only.filter(name => !matched.has(name));
  if (missing.length > 0) {
    throw new Error(
      `Unknown plugin ${missing
        .map(name => `'${name}'`)
        .join(
          ', ',
        )}. Generate plugins first, then pass a directory name, plugin id, or package name.`,
    );
  }
  return selected;
}

function runBundle(
  plugin: PluginPackage,
  args: string[],
  verbose: boolean,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliBin, ...args], {
      cwd: plugin.directory,
      stdio: verbose ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let output = '';
    if (!verbose) {
      child.stdout?.on('data', chunk => {
        output += chunk.toString();
      });
      child.stderr?.on('data', chunk => {
        output += chunk.toString();
      });
    }
    child.on('error', reject);
    child.on('exit', code => {
      if (code === 0) {
        resolve();
        return;
      }
      const error = new Error(
        `bundle failed for ${plugin.name} (exit ${code ?? 'signal'})`,
      );
      if (output.trim()) {
        error.message += `\n${output.trim()}`;
      }
      reject(error);
    });
  });
}

// The CLI stamps bundle files with a fixed mtime. The backend etag is that
// mtime plus the file size, so a rebuild of the same size is served as 304
// and the browser keeps the previous remote.
async function refreshOutputTimestamps(directory: string): Promise<void> {
  const now = new Date();
  const entries = await fs.readdir(directory, { withFileTypes: true });
  await Promise.all(
    entries.map(async entry => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await refreshOutputTimestamps(entryPath);
        return;
      }
      await fs.utimes(entryPath, now, now);
    }),
  );
}

async function mapPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<Array<{ item: T; error: unknown }>> {
  const queue = [...items];
  const failures: Array<{ item: T; error: unknown }> = [];
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      for (;;) {
        const item = queue.shift();
        if (!item) {
          return;
        }
        try {
          await worker(item);
        } catch (error) {
          failures.push({ item, error });
        }
      }
    },
  );
  await Promise.all(runners);
  return failures;
}

async function main(): Promise<void> {
  const values = takeArgs(usage, {
    concurrency: { type: 'string' },
    only: { type: 'string', multiple: true },
    'no-build': { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
  });

  const concurrency = readInteger(
    'concurrency',
    argString(values, 'concurrency'),
    4,
  );
  if (concurrency < 1) {
    throw new Error('--concurrency must be at least 1');
  }
  const only = argStrings(values, 'only');
  const verbose = argBoolean(values, 'verbose');
  const noBuild = argBoolean(values, 'no-build');

  await fs.access(cliBin).catch(() => {
    throw new Error(`Could not find the Backstage CLI at ${cliBin}`);
  });

  const selected = selectPlugins(await listPlugins(), only);
  if (only.length === 0) {
    await fs.rm(distDir, { recursive: true, force: true });
  }
  await fs.mkdir(distDir, { recursive: true });

  const bundleArgs = [
    'package',
    'bundle',
    '--output-destination',
    distDir,
    '--clean',
  ];
  if (noBuild) {
    bundleArgs.push('--no-build');
  }
  if (verbose) {
    bundleArgs.push('--verbose');
  }

  const started = Date.now();
  let finished = 0;
  console.log(
    `Bundling ${selected.length} plugin${
      selected.length === 1 ? '' : 's'
    } with concurrency ${concurrency}`,
  );

  const failures = await mapPool(selected, concurrency, async plugin => {
    await runBundle(plugin, bundleArgs, verbose);
    finished += 1;
    console.log(`Bundled ${plugin.pluginId} (${finished}/${selected.length})`);
  });

  await refreshOutputTimestamps(distDir);

  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  if (failures.length > 0) {
    for (const failure of failures) {
      const plugin = failure.item as PluginPackage;
      console.error(`\n${plugin.pluginId} failed.`);
      console.error(
        failure.error instanceof Error
          ? failure.error.message
          : String(failure.error),
      );
    }
    throw new Error(
      `${failures.length} of ${selected.length} bundles failed in ${elapsed}s`,
    );
  }

  console.log(
    `Bundled ${selected.length} plugin${
      selected.length === 1 ? '' : 's'
    } in ${elapsed}s`,
  );
  console.log(`Output: ${distDir}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
