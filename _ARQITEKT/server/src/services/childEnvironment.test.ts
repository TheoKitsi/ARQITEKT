import { createChildEnvironment } from './childEnvironment.js';

describe('createChildEnvironment', () => {
  it('keeps operating-system variables and removes Hub credentials', () => {
    const result = createChildEnvironment({}, {
      PATH: 'C:\\tools',
      SYSTEMROOT: 'C:\\Windows',
      GITHUB_TOKEN: 'secret',
      ANTHROPIC_API_KEY: 'secret',
      SMTP_PASS: 'secret',
    });

    expect(result).toEqual({
      PATH: 'C:\\tools',
      SYSTEMROOT: 'C:\\Windows',
    });
  });

  it('exposes explicitly prefixed child variables without the prefix', () => {
    const result = createChildEnvironment({}, {
      ARQITEKT_CHILD_API_URL: 'https://example.test',
      ARQITEKT_CHILD_FEATURE_FLAG: 'enabled',
    });

    expect(result).toEqual({
      API_URL: 'https://example.test',
      FEATURE_FLAG: 'enabled',
    });
  });

  it('applies trusted overrides last', () => {
    const result = createChildEnvironment({ NODE_ENV: 'production' }, {
      ARQITEKT_CHILD_NODE_ENV: 'development',
    });

    expect(result.NODE_ENV).toBe('production');
  });
});
