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
import { repoRoot } from './paths';

export type PluginSpec = {
  index: number;
  pluginId: string;
  packageName: string;
  directoryName: string;
  title: string;
  heavy: boolean;
  heavyBytes: number;
};

export type GenerateManifest = {
  count: number;
  heavy: number;
  heavyBytes: number;
  plugins: Array<
    Pick<
      PluginSpec,
      'pluginId' | 'packageName' | 'directoryName' | 'heavy' | 'heavyBytes'
    >
  >;
};

const COPYRIGHT = `/*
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
`;

export function createPluginSpecs(
  count: number,
  heavy: number,
  heavyBytes: number,
): PluginSpec[] {
  const width = Math.max(3, String(count).length);
  return Array.from({ length: count }, (_, offset) => {
    const index = offset + 1;
    const suffix = String(index).padStart(width, '0');
    const pluginId = `perf-${suffix}`;
    return {
      index,
      pluginId,
      packageName: `@internal/plugin-${pluginId}`,
      directoryName: `plugin-${pluginId}`,
      title: `Perf ${suffix}`,
      heavy: index <= heavy,
      heavyBytes,
    };
  });
}

export function manifestFromSpecs(
  specs: PluginSpec[],
  heavyBytes: number,
): GenerateManifest {
  return {
    count: specs.length,
    heavy: specs.filter(spec => spec.heavy).length,
    heavyBytes,
    plugins: specs.map(spec => ({
      pluginId: spec.pluginId,
      packageName: spec.packageName,
      directoryName: spec.directoryName,
      heavy: spec.heavy,
      heavyBytes: spec.heavy ? spec.heavyBytes : 0,
    })),
  };
}

/**
 * Versions are recorded for humans reading the generated package. Module
 * resolution still walks up to the Backstage repo `node_modules`, so the
 * plugins compile against this checkout.
 */
type DependencyVersions = {
  frontendPluginApi: string;
  react: string;
  reactDom: string;
  reactRouter: string;
  reactRouterDom: string;
};

async function dependencyVersions(): Promise<DependencyVersions> {
  const appPackage = JSON.parse(
    await fs.readFile(path.join(repoRoot, 'packages/app/package.json'), 'utf8'),
  ) as { dependencies: Record<string, string> };
  const apiPackage = JSON.parse(
    await fs.readFile(
      path.join(repoRoot, 'packages/frontend-plugin-api/package.json'),
      'utf8',
    ),
  ) as { version: string };

  return {
    frontendPluginApi: apiPackage.version,
    react: appPackage.dependencies.react,
    reactDom: appPackage.dependencies['react-dom'],
    reactRouter: appPackage.dependencies['react-router'],
    reactRouterDom: appPackage.dependencies['react-router-dom'],
  };
}

function payloadSource(bytes: number, seed: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let state = seed >>> 0;
  let payload = '';
  for (let i = 0; i < bytes; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    payload += alphabet[state % alphabet.length];
  }
  return `${COPYRIGHT}
// Generated payload. The page renders this string so the minifier keeps it.
export const payload = ${JSON.stringify(payload)};
`;
}

export async function loadDependencyVersions(): Promise<DependencyVersions> {
  return dependencyVersions();
}

export function pluginFiles(
  spec: PluginSpec,
  versions: DependencyVersions,
): Record<string, string> {
  const packageJson = {
    name: spec.packageName,
    version: '0.0.0',
    private: true,
    license: 'Apache-2.0',
    backstage: {
      role: 'frontend-plugin',
      pluginId: spec.pluginId,
    },
    sideEffects: false,
    main: 'src/index.ts',
    types: 'src/index.ts',
    exports: {
      '.': './src/index.ts',
      './package.json': './package.json',
    },
    typesVersions: {
      '*': {
        'package.json': ['package.json'],
      },
    },
    files: ['dist'],
    dependencies: {
      '@backstage/frontend-plugin-api': versions.frontendPluginApi,
    },
    peerDependencies: {
      react: versions.react,
      'react-dom': versions.reactDom,
      'react-router': versions.reactRouter,
      'react-router-dom': versions.reactRouterDom,
    },
  };

  const pageSource = spec.heavy
    ? `${COPYRIGHT}
import { payload } from '../payload';

/** Generated page for ${spec.pluginId}. */
export const PerfPage = () => (
  <article>
    <h1>${spec.title}</h1>
    <p>payload bytes: {payload.length}</p>
    <pre hidden>{payload}</pre>
  </article>
);
`
    : `${COPYRIGHT}
/** Generated page for ${spec.pluginId}. */
export const PerfPage = () => (
  <article>
    <h1>${spec.title}</h1>
  </article>
);
`;

  const files: Record<string, string> = {
    'package.json': `${JSON.stringify(packageJson, null, 2)}\n`,
    // An empty lockfile makes `yarn pack` treat the plugin as its own project.
    // Without it, Yarn refuses to pack a directory that is not in the
    // Backstage repository workspaces.
    'yarn.lock': '',
    'src/index.ts': `${COPYRIGHT}
export { ${camelCase(spec.pluginId)} as default } from './plugin';
`,
    'src/routes.ts': `${COPYRIGHT}
import { createRouteRef } from '@backstage/frontend-plugin-api';

export const rootRouteRef = createRouteRef();
`,
    'src/plugin.tsx': `${COPYRIGHT}
import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { rootRouteRef } from './routes';

const icon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="6" fill="currentColor" />
  </svg>
);

const page = PageBlueprint.make({
  params: {
    path: '/${spec.pluginId}',
    title: '${spec.title}',
    routeRef: rootRouteRef,
    icon,
    loader: () => import('./components/Page').then(m => <m.PerfPage />),
  },
});

export const ${camelCase(spec.pluginId)} = createFrontendPlugin({
  pluginId: '${spec.pluginId}',
  extensions: [page],
  routes: {
    root: rootRouteRef,
  },
});
`,
    'src/components/Page.tsx': pageSource,
  };

  if (spec.heavy) {
    files['src/payload.ts'] = payloadSource(spec.heavyBytes, spec.index);
  }

  return files;
}

function camelCase(pluginId: string): string {
  const parts = pluginId.split('-');
  return (
    parts[0] +
    parts
      .slice(1)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')
  );
}
