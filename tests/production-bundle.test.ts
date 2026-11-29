import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function getAllFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    // Skip cache directory if present
    if (file === 'cache') continue;
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      getAllFiles(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

describe('Production Bundle Scan', () => {
  const bannedStrings = ['Stanford HAI', 'Speculative Decoupling', '2403.11894'];

  it('production build output (.next) must not contain fabricated research mock strings', () => {
    const nextDir = path.resolve(process.cwd(), '.next');
    if (!fs.existsSync(nextDir)) {
      console.warn('.next directory does not exist yet. Run `npm run build` first.');
      return;
    }
    // `next dev` leaves BUILD_ID empty. A production build writes a real id,
    // so a running dev server must not fail this production-only assertion.
    const buildIdPath = path.join(nextDir, 'BUILD_ID');
    const buildId = fs.existsSync(buildIdPath) ? fs.readFileSync(buildIdPath, 'utf8').trim() : '';
    if (!buildId) {
      console.warn('Skipping production bundle scan: .next is a development build.');
      return;
    }

    const files = getAllFiles(nextDir).filter(
      (file) => !file.includes(`${path.sep}static${path.sep}development${path.sep}`)
    );
    expect(files.length).toBeGreaterThan(0);

    const violations: { file: string; stringFound: string }[] = [];

    for (const file of files) {
      // Only inspect text/code files (js, html, json, css, txt)
      if (!/\.(js|mjs|cjs|html|json|txt|map)$/i.test(file)) continue;

      try {
        const content = fs.readFileSync(file, 'utf8');
        for (const banned of bannedStrings) {
          if (content.includes(banned)) {
            violations.push({ file: path.relative(process.cwd(), file), stringFound: banned });
          }
        }
      } catch {
        // Skip unreadable files
      }
    }

    expect(
      violations,
      `Banned mock strings found in production build (.next):\n${JSON.stringify(violations, null, 2)}`
    ).toEqual([]);
  });
});
