import { readFile, readdir, stat } from 'fs/promises';
import { join } from 'path';
import { parseFrontmatter } from './frontmatter.js';

export interface IndexedArtifactFile {
  body: string;
  content: string;
  filePath: string;
  frontmatter: Record<string, unknown>;
}

/** Scan requirement Markdown files once and index them by frontmatter ID. */
export async function buildArtifactIndex(reqPath: string): Promise<Map<string, IndexedArtifactFile>> {
  const index = new Map<string, IndexedArtifactFile>();

  async function scan(dir: string): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = join(dir, entry);
      let info;
      try {
        info = await stat(fullPath);
      } catch {
        continue;
      }

      if (info.isDirectory()) {
        await scan(fullPath);
        continue;
      }

      if (!entry.endsWith('.md') || entry.startsWith('_') || entry.startsWith('.')) continue;

      try {
        const content = await readFile(fullPath, 'utf-8');
        const { data: frontmatter, body } = parseFrontmatter(content);
        if (frontmatter.id) {
          index.set(String(frontmatter.id), { body, content, filePath: fullPath, frontmatter });
        }
      } catch {
        // Validation reports malformed artifacts separately; indexing remains best-effort.
      }
    }
  }

  await scan(reqPath);
  return index;
}
