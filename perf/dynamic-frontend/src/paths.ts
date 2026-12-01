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

import path from 'node:path';

/** Directory of the perf harness (`perf/dynamic-frontend`). */
export const harnessDir = path.resolve(__dirname, '..');

/** Backstage repository root. */
export const repoRoot = path.resolve(harnessDir, '../..');

export const pluginsDir = path.join(harnessDir, 'plugins');

export const distDir = path.join(harnessDir, 'dist');

export const manifestPath = path.join(pluginsDir, 'manifest.json');

/** CLI binary from this checkout. Runs TypeScript source when `packages/cli/src` exists. */
export const cliBin = path.join(repoRoot, 'packages/cli/bin/backstage-cli');
