import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  productionBrowserSourceMaps: false,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  // Constrain file tracing to project root and exclude non-runtime artifacts
  outputFileTracingRoot: path.resolve(__dirname),
  outputFileTracingExcludes: {
    "*": [
      // Static public assets
      "./public/**/*",
      "public/**/*",
      "public/**",
      // Next build cache
      "./.next/cache/**/*",
      ".next/cache/**/*",
      ".next/cache/**",
      // Compiler and bundler dev-only dependencies
      "./node_modules/@swc/**/*",
      "node_modules/@swc/**/*",
      "node_modules/@swc/**",
      "./node_modules/@next/swc*/**/*",
      "node_modules/@next/swc*/**/*",
      "node_modules/@next/swc*/**",
      "./node_modules/@next/swc-*/**/*",
      "node_modules/@next/swc-*/**/*",
      "node_modules/@next/swc-*/**",
      "./node_modules/@esbuild/**/*",
      "node_modules/@esbuild/**/*",
      "node_modules/@esbuild/**",
      "./node_modules/esbuild/**/*",
      "node_modules/esbuild/**/*",
      "node_modules/esbuild/**",
      "./node_modules/typescript/**/*",
      "node_modules/typescript/**/*",
      "node_modules/typescript/**",
      "./node_modules/@types/**/*",
      "node_modules/@types/**/*",
      "node_modules/@types/**",
      "./node_modules/rollup/**/*",
      "node_modules/rollup/**/*",
      "node_modules/rollup/**",
      "./node_modules/@rollup/**/*",
      "node_modules/@rollup/**/*",
      "node_modules/@rollup/**",
      "./node_modules/caniuse-lite/**/*",
      "node_modules/caniuse-lite/**/*",
      "node_modules/caniuse-lite/**",
      "./node_modules/terser/**/*",
      "node_modules/terser/**/*",
      "node_modules/terser/**",
      "./node_modules/uglify-js/**/*",
      "node_modules/uglify-js/**/*",
      "node_modules/uglify-js/**",
      "./node_modules/webpack/**/*",
      "node_modules/webpack/**/*",
      "node_modules/webpack/**",
      // Test and browser runners
      "./node_modules/@playwright/**/*",
      "node_modules/@playwright/**/*",
      "node_modules/@playwright/**",
      "./node_modules/playwright/**/*",
      "node_modules/playwright/**/*",
      "node_modules/playwright/**",
      "./node_modules/playwright-core/**/*",
      "node_modules/playwright-core/**/*",
      "node_modules/playwright-core/**",
      "./node_modules/vitest/**/*",
      "node_modules/vitest/**/*",
      "node_modules/vitest/**",
      "./node_modules/@vitest/**/*",
      "node_modules/@vitest/**/*",
      "node_modules/@vitest/**",
      "./node_modules/vite/**/*",
      "node_modules/vite/**/*",
      "node_modules/vite/**",
      // CSS tooling
      "./node_modules/tailwindcss/**/*",
      "node_modules/tailwindcss/**/*",
      "node_modules/tailwindcss/**",
      "./node_modules/postcss/**/*",
      "node_modules/postcss/**/*",
      "node_modules/postcss/**",
      "./node_modules/autoprefixer/**/*",
      "node_modules/autoprefixer/**/*",
      "node_modules/autoprefixer/**",
      // Native image modules
      "./node_modules/@img/**/*",
      "node_modules/@img/**/*",
      "node_modules/@img/**",
      "./node_modules/sharp/**/*",
      "node_modules/sharp/**/*",
      "node_modules/sharp/**",
      // Test suites, scripts and docs
      "./tests/**/*",
      "tests/**/*",
      "tests/**",
      "./scripts/**/*",
      "scripts/**/*",
      "scripts/**",
      "./assets/**/*",
      "assets/**/*",
      "assets/**",
      "**/*.test.ts",
      "**/*.test.tsx",
      "**/*.spec.ts",
      "**/*.spec.tsx",
      "**/*.md",
      "**/*.map",
      // Leftover media, python, database, and archive binaries
      "**/*.py",
      "**/*.pyc",
      "**/*.db",
      "**/*.sqlite",
      "**/*.sqlite3",
      "**/*.zip",
      "**/*.tar",
      "**/*.tar.gz",
      "**/*.tgz",
      "**/*.gz",
      "**/*.webm",
      "**/*.mp4",
      "**/*.mov",
      "**/*.png",
      "**/*.jpg",
      "**/*.jpeg",
      "**/*.svg",
    ],
  },
  webpack: (config, { webpack }) => {
    // The mock stream contains fabricated fixture papers. It must exist only
    // in dev builds (where browser tests can opt in at runtime); replacing the
    // module with a fixture-free stub keeps every mock string out of a real
    // production bundle.
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_MOCK !== '1') {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /dev[/\\]mockStream$/,
          path.resolve(__dirname, 'src/dev/mockStream.disabled.ts')
        )
      );
    }
    return config;
  },
};

export default nextConfig;
