# Dynamic frontend performance harness

This is a local Backstage checkout harness for frontend dynamic plugins. It
loads many module-federation remotes into a small host so changes to the CLI
bundler and the host framework can be compared on the same set of plugins.

The example app (`yarn start`) is unchanged. This host is
`example-app-dynamic` and `example-backend-dynamic`.

## What is committed

- `packages/app-dynamic` and `packages/backend-dynamic`, wired with
  `dynamicFrontendFeaturesLoader` and `dynamicPluginsFeatureLoader`.
- This directory's scripts, config, and nested workspace root.

Generated plugins and bundle output are gitignored:

- `perf/dynamic-frontend/plugins/`
- `perf/dynamic-frontend/dist/`

`plugins/*` is a Yarn workspace of `perf/dynamic-frontend`, not of the
Backstage repository. `package bundle` discovers those packages from this
nested workspace, and each plugin has an empty `yarn.lock` so `yarn pack`
does not try to pack it as part of the repository. They stay out of the
repository `yarn.lock`. Do not run `yarn install` inside this directory.
Plugin imports resolve from the repository `node_modules`, so bundles use
this checkout.

## Prepare plugins

From the repository root:

```bash
yarn perf:dynamic:generate
yarn perf:dynamic:bundle
```

`generate` writes 100 thin frontend plugins. Each one is a new-frontend-system
plugin with one lazy page. The plugins directory is replaced on every run.

```bash
yarn perf:dynamic:generate --count 100 --heavy 10 --heavy-bytes 65536
```

`--heavy` marks the first N plugins with an extra lazy module of
`--heavy-bytes` characters. The page renders that string, so the minifier
keeps it in the lazy chunk. Thin plugins measure the cost of another remote.
Heavy plugins give the remote bundler a chunk that is not in the shared
dependency set.

`bundle` runs this checkout's `backstage-cli package bundle` for each plugin
and writes `perf/dynamic-frontend/dist`. The CLI runs from `packages/cli/src`,
so uncommitted CLI changes are included. A full bundle replaces `dist`.
Output file times are then set to now, so the backend etag changes and the
browser fetches the new remotes.

```bash
yarn perf:dynamic:bundle --only perf-001
yarn perf:dynamic:bundle --concurrency 2 --verbose
```

## Run the host

```bash
yarn start:dynamic
```

That command passes `--config ../../perf/dynamic-frontend/app-config.dynamic.yaml`.
`repo start` forwards its own `--config` to the backend process. The config
path on each package's start script is not enough for the backend.

The frontend listens on <http://localhost:3000> and the backend on
<http://localhost:7007>. The backend serves each remote from `dist/`, and the
frontend loader installs every exposed feature. The host signs in a local
guest immediately. It does not install the catalog, the auth backend, or the
example app's plugins. `app.packages` is unset, so feature discovery stays
off.

`yarn start` still runs the example app.

## What to rebuild

| You changed                                                                                                                                                | What to run                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| CLI or module-federation bundler (`packages/cli`, `packages/cli-module-build`)                                                                             | `yarn perf:dynamic:bundle`, then reload the browser                                                        |
| Host framework (`frontend-dynamic-feature-loader`, `frontend-defaults`, `frontend-app-api`, `module-federation-common`, `backend-dynamic-feature-service`) | Save the file. The dev servers compile workspace source. Reload the browser so it fetches `/remotes` again |
| Shared dependency list in `module-federation-common`                                                                                                       | Bundle again, then reload. Remotes and the host both have to pick up the new list                          |

A backend-only change restarts with the backend dev server. Remote assets are
static files. Editing a plugin's source does not appear in the app until that
plugin is bundled again.

## Layout

```text
perf/dynamic-frontend/
  app-config.dynamic.yaml  host config, including dynamicPlugins.rootDirectory
  package.json             nested workspace root (plugins/*)
  src/                     generate and bundle scripts
  plugins/                 generated, gitignored
  dist/                    package bundle output, gitignored
packages/app-dynamic/
packages/backend-dynamic/
```
