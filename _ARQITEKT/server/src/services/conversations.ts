import { readFile, readdir, writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { resolveProjectById } from './projects.js';
import { parseFrontmatter } from './frontmatter.js';
import { parseYaml } from './yaml.js';
import { createLogger } from './logger.js';
import type { ChatMessage } from '../types/project.js';

const log = createLogger('conversations');

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
}

/**
 * Get the conversations directory for a project, creating it if needed.
 */
async function getConversationsDir(projectId: string): Promise<string> {
  const dirPath = join(await resolveProjectById(projectId), 'requirements', 'conversations');
  await mkdir(dirPath, { recursive: true });
  return dirPath;
}

/**
 * Parse chat messages from a markdown body.
 * Messages are formatted as:
 *   ## User
 *   message text
 *
 *   ## Assistant
 *   response text
 */
function parseMessages(body: string, separator?: unknown): ChatMessage[] {
  const messages: ChatMessage[] = [];
  // Split on ## headings that indicate role
  const sections = typeof separator === 'string' && separator
    ? body.replace(/\r\n/g, '\n').trimStart().split(`\n\n<!-- ${separator} -->\n\n`).map((section) => section.replace(/^## /, ''))
    : body.split(/^## (?=(?:user|assistant|system)\s*$)/im).filter(Boolean);

  for (const section of sections) {
    const newlineIndex = section.indexOf('\n');
    if (newlineIndex === -1) continue;

    const heading = section.substring(0, newlineIndex).trim().toLowerCase();
    const content = section.substring(newlineIndex + 1).trim();

    let role: ChatMessage['role'];
    if (heading === 'user') {
      role = 'user';
    } else if (heading === 'assistant') {
      role = 'assistant';
    } else if (heading === 'system') {
      role = 'system';
    } else {
      continue;
    }

    if (content) {
      messages.push({ role, content });
    }
  }

  return messages;
}

/**
 * Serialize chat messages to markdown body format.
 */
function serializeMessages(messages: ChatMessage[], separator: string): string {
  return messages
    .map((msg) => {
      const heading = msg.role.charAt(0).toUpperCase() + msg.role.slice(1);
      return `## ${heading}\n\n${msg.content}`;
    })
    .join(`\n\n<!-- ${separator} -->\n\n`);
}

function decodeConversation(content: string, fallbackId: string): Conversation {
  const { data, body } = parseFrontmatter(content);
  const header = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  // Old conversations used loosely escaped, hand-written frontmatter.
  const fm = data.separator && header ? parseYaml(header[1]!) : data;
  return {
    id: String(fm.id || fallbackId),
    title: String(fm.title || fallbackId),
    messages: parseMessages(body, fm.separator),
    createdAt: String(fm.created ?? ''),
  };
}

/**
 * List all conversations for a project.
 */
export async function listConversations(projectId: string): Promise<Conversation[]> {
  const dirPath = await getConversationsDir(projectId);
  const conversations: Conversation[] = [];

  let files: string[];
  try {
    files = await readdir(dirPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.error({ err, projectId }, 'Error reading conversations directory');
    }
    return conversations;
  }

  const mdFiles = files.filter(
    (f) => f.endsWith('.md') && !f.startsWith('_') && !f.startsWith('.')
  );

  for (const file of mdFiles) {
    try {
      const content = await readFile(join(dirPath, file), 'utf-8');
      conversations.push(decodeConversation(content, file.replace('.md', '')));
    } catch {
      // Skip unreadable files
    }
  }

  return conversations;
}

/**
 * Save a new conversation for a project.
 * Auto-generates CONV-{N} IDs based on existing conversations.
 */
export async function saveConversation(
  projectId: string,
  data: { title: string; messages: ChatMessage[] }
): Promise<Conversation> {
  const dirPath = await getConversationsDir(projectId);

  // Determine next CONV-{N} id
  let maxNum = 0;
  try {
    const files = await readdir(dirPath);
    for (const file of files) {
      const match = file.match(/^CONV-(\d+)/i);
      if (match) {
        const num = parseInt(match[1]!, 10);
        if (num > maxNum) maxNum = num;
      }
    }
  } catch {
    // Directory may not exist yet (already created by getConversationsDir)
  }

  const createdAt = new Date().toISOString();
  const separator = randomUUID();
  const body = serializeMessages(data.messages, separator);
  for (let next = maxNum + 1; ; next++) {
    const id = `CONV-${next}`;
    const title = data.title.replace(/\s+/g, ' ').trim();
    const fileContent = `---\nid: "${id}"\ntitle: ${JSON.stringify(title)}\ncreated: "${createdAt}"\nseparator: ${separator}\n---\n\n${body}\n`;
    try {
      await writeFile(join(dirPath, `${id}.md`), fileContent, { flag: 'wx' });
      return { id, title, messages: data.messages, createdAt };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

/**
 * Read a single conversation by ID.
 */
export async function readConversation(
  projectId: string,
  convId: string
): Promise<Conversation> {
  const dirPath = await getConversationsDir(projectId);

  // Try direct filename match first
  const directPath = join(dirPath, `${convId}.md`);
  try {
    const content = await readFile(directPath, 'utf-8');
    return decodeConversation(content, convId);
  } catch {
    // Direct filename didn't match, search all files
  }

  // Search all files for matching frontmatter id
  let files: string[];
  try {
    files = await readdir(dirPath);
  } catch {
    const err = new Error(`Conversation "${convId}" not found in project "${projectId}"`) as Error & { status: number };
    err.status = 404;
    throw err;
  }

  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    try {
      const content = await readFile(join(dirPath, file), 'utf-8');
      const conversation = decodeConversation(content, file.replace('.md', ''));
      if (conversation.id === convId) return conversation;
    } catch {
      // Skip unreadable files
    }
  }

  const err = new Error(`Conversation "${convId}" not found in project "${projectId}"`) as Error & { status: number };
  err.status = 404;
  throw err;
}
