// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

import type { ConfigEnv, PluginOption } from "vite";
const lovable = defineConfig({
  vite: {
    resolve: { tsconfigPaths: true },
    plugins: [
      {
        name: "nitro-rolldown-output",
        enforce: "post",
        configEnvironment(name, config) {
          if (name !== "nitro") return;
          const output = config.build?.rolldownOptions?.output;
          for (const options of Array.isArray(output) ? output : [output]) {
            if (options?.codeSplitting && options.inlineDynamicImports === false)
              delete options.inlineDynamicImports;
          }
        },
      },
    ],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});

// Vite 8 resolves the workspace paths natively. The preset still adds the legacy resolver.
export default async function config(env: ConfigEnv) {
  const vite = await lovable(env);
  const keep = (plugin: PluginOption) =>
    !plugin || !("name" in plugin) || plugin.name !== "vite-tsconfig-paths";
  if (vite.plugins) vite.plugins = vite.plugins.filter(keep);
  return vite;
}
