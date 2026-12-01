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

import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';

const homeRouteRef = createRouteRef();

const icon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="6" fill="currentColor" />
  </svg>
);

const homePage = PageBlueprint.make({
  params: {
    path: '/',
    title: 'Performance',
    routeRef: homeRouteRef,
    icon,
    loader: async () => <HomePage />,
  },
});

function HomePage() {
  return (
    <article>
      <h1>Dynamic plugin performance</h1>
      <div>Plugin pages in the sidebar are module federation remotes.</div>
    </article>
  );
}

export const homePlugin = createFrontendPlugin({
  pluginId: 'perf-host',
  extensions: [homePage],
  routes: {
    root: homeRouteRef,
  },
});
