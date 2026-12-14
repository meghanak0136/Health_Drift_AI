import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { UserConfig } from "vite";

export default (env: { mode: string; command: "build" | "serve" }) =>
  defineConfig({
    nitro: false,
    tanstackStart: {
        server: { entry: "server" },
        ...(env.mode === "android"
          ? {
              spa: {
                enabled: true,
                prerender: { outputPath: "/index.html" },
              },
            }
          : {}),
    },
    vite: {
      plugins: [
        cloudflare({ viteEnvironment: { name: "ssr" } }),
        {
          name: "rolldown-to-rollup-shim",
          enforce: "post",
          config(config: UserConfig) {
            const envs = config.environments as
              | Record<string, { build?: { rolldownOptions?: unknown; rollupOptions?: unknown } }>
              | undefined;
            if (envs) {
              for (const envName of Object.keys(envs)) {
                const envConf = envs[envName];
                if (envConf?.build?.rolldownOptions && !envConf.build.rollupOptions) {
                  envConf.build.rollupOptions = envConf.build.rolldownOptions;
                }
              }
            }
          },
          configEnvironment(
            name: string,
            config: { build?: { rolldownOptions?: unknown; rollupOptions?: unknown } },
          ) {
            if (config.build?.rolldownOptions && !config.build.rollupOptions) {
              config.build.rollupOptions = config.build.rolldownOptions;
            }
          },
        },
      ],
    },
  })(env);
