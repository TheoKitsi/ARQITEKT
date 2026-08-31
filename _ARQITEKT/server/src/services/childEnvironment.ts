const SAFE_ENV_KEYS = new Set([
  'ALLUSERSPROFILE',
  'APPDATA',
  'COLORTERM',
  'COMSPEC',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LOCALAPPDATA',
  'LOGONSERVER',
  'NUMBER_OF_PROCESSORS',
  'OS',
  'PATH',
  'PATHEXT',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMW6432',
  'PROMPT',
  'PSMODULEPATH',
  'PUBLIC',
  'SHELL',
  'SYSTEMDRIVE',
  'SYSTEMROOT',
  'TEMP',
  'TERM',
  'TMP',
  'USERDOMAIN',
  'USERNAME',
  'USERPROFILE',
  'WINDIR',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
]);

/** Build a usable child-process environment without Hub credentials. */
export function createChildEnvironment(
  overrides: Record<string, string> = {},
  source: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const environment: Record<string, string> = {};

  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && (SAFE_ENV_KEYS.has(key.toUpperCase()) || key.startsWith('ARQITEKT_CHILD_'))) {
      const childKey = key.startsWith('ARQITEKT_CHILD_') ? key.slice('ARQITEKT_CHILD_'.length) : key;
      if (childKey) environment[childKey] = value;
    }
  }

  return { ...environment, ...overrides };
}
