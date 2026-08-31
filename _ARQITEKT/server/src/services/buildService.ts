import { spawn } from 'child_process';
import { join } from 'path';
import { stat, readFile } from 'fs/promises';
import { platform } from 'os';
import { createChildEnvironment } from './childEnvironment.js';
import { resolveProjectById } from './projects.js';
import { createLogger } from './logger.js';

const log = createLogger('buildService');

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Framework = 'nextjs' | 'vite' | 'node' | 'flutter';

interface CommandResult {
  code: number | null;
  output: string;
  error?: string;
}

export interface BuildResult {
  success: boolean;
  framework: Framework;
  output: string;
  durationMs: number;
  message?: string;
}

// ---------------------------------------------------------------------------
// Framework detection
// ---------------------------------------------------------------------------

async function detectFramework(appDir: string): Promise<Framework> {
  const checks: Array<{ file: string; framework: Framework }> = [
    { file: 'pubspec.yaml', framework: 'flutter' },
    { file: 'next.config.js', framework: 'nextjs' },
    { file: 'next.config.ts', framework: 'nextjs' },
    { file: 'next.config.mjs', framework: 'nextjs' },
    { file: 'vite.config.ts', framework: 'vite' },
    { file: 'vite.config.js', framework: 'vite' },
    { file: 'vite.config.mjs', framework: 'vite' },
  ];

  for (const { file, framework } of checks) {
    try {
      await stat(join(appDir, file));
      return framework;
    } catch { /* not found */ }
  }
  return 'node';
}

function getBuildCommand(framework: Framework): { cmd: string; args: string[] } {
  const npm = getNpmCommand();
  switch (framework) {
    case 'nextjs': return { cmd: npm, args: ['run', 'build'] };
    case 'vite':   return { cmd: npm, args: ['run', 'build'] };
    case 'flutter': return { cmd: 'flutter', args: ['build', 'apk', '--release'] };
    case 'node':
    default:       return { cmd: npm, args: ['run', 'build'] };
  }
}

function getNpmCommand(): string {
  return platform() === 'win32' ? 'npm.cmd' : 'npm';
}

function runCommand(
  cmd: string,
  args: string[],
  cwd: string,
  environment: Record<string, string> = { NODE_ENV: 'production' },
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const chunks: string[] = [];
    const child = spawn(cmd, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: createChildEnvironment(environment),
    });

    child.stdout?.on('data', (data: Buffer) => chunks.push(data.toString()));
    child.stderr?.on('data', (data: Buffer) => chunks.push(data.toString()));
    child.once('error', (error) => {
      resolve({ code: null, output: chunks.join(''), error: error.message });
    });
    child.once('close', (code) => resolve({ code, output: chunks.join('') }));
  });
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

/**
 * Run the build command for a project. Captures stdout/stderr and returns
 * a structured result.
 */
export async function buildProject(projectId: string): Promise<BuildResult> {
  const projectPath = await resolveProjectById(projectId);
  const appDir = join(projectPath, 'app');

  // Confirm app directory exists
  try {
    await stat(appDir);
  } catch {
    return { success: false, framework: 'node', output: '', durationMs: 0, message: 'No app directory found. Run scaffold first.' };
  }

  // Check package.json for build script (non-flutter)
  const framework = await detectFramework(appDir);
  if (framework !== 'flutter') {
    try {
      const pkg = JSON.parse(await readFile(join(appDir, 'package.json'), 'utf-8'));
      if (!pkg.scripts?.build) {
        return { success: false, framework, output: '', durationMs: 0, message: 'No "build" script found in package.json' };
      }
    } catch {
      return { success: false, framework, output: '', durationMs: 0, message: 'Cannot read package.json in app directory' };
    }
  }

  const { cmd, args } = getBuildCommand(framework);
  log.info({ projectId, framework, cmd, args }, 'Starting build');

  const start = Date.now();
  let installOutput = '';

  if (framework !== 'flutter') {
    try {
      await stat(join(appDir, 'node_modules'));
    } catch {
      log.info({ projectId }, 'Dependencies missing; installing before first build');
      const install = await runCommand(
        getNpmCommand(),
        ['install', '--no-audit', '--no-fund'],
        appDir,
        { NODE_ENV: 'development' },
      );
      installOutput = `$ npm install --no-audit --no-fund\n${install.output}`;
      if (install.code !== 0) {
        return {
          success: false,
          framework,
          output: installOutput,
          durationMs: Date.now() - start,
          message: install.error
            ? `Dependency installation error: ${install.error}`
            : `Dependency installation failed with exit code ${install.code}`,
        };
      }
    }
  }

  const build = await runCommand(cmd, args, appDir);
  const success = build.code === 0;
  const output = `${installOutput}${installOutput ? '\n' : ''}$ ${cmd} ${args.join(' ')}\n${build.output}`;
  log.info({ projectId, success, code: build.code, durationMs: Date.now() - start }, 'Build finished');
  return {
    success,
    framework,
    output,
    durationMs: Date.now() - start,
    message: build.error
      ? `Build process error: ${build.error}`
      : success ? 'Build completed successfully' : `Build failed with exit code ${build.code}`,
  };
}
