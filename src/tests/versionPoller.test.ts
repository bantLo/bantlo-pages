import { describe, it, expect, beforeEach, vi } from 'vitest';
import { parseVersionInfo, checkVersion } from '../versionPoller';

const SHELL = `<!doctype html>
<html lang="en"><head><title>bantLo</title></head>
<body class="bg-black text-white"><div id="root"></div></body></html>`;

describe('parseVersionInfo', () => {
  it('accepts the JSON version file', () => {
    const text = JSON.stringify({ version: '2.5.1', message: 'hi', published_at: '2026-09-13T23:25:11.000Z' });
    expect(parseVersionInfo(text)).toMatchObject({ version: '2.5.1', message: 'hi' });
  });

  it('accepts a legacy plain-text version', () => {
    expect(parseVersionInfo('2.3.1\n')).toEqual({ version: '2.3.1' });
  });

  it('rejects an HTML document served in place of the version file', () => {
    expect(parseVersionInfo(SHELL)).toBeNull();
  });

  it('rejects empty, malformed and version-less bodies', () => {
    expect(parseVersionInfo('')).toBeNull();
    expect(parseVersionInfo('{not json')).toBeNull();
    expect(parseVersionInfo(JSON.stringify({ message: 'no version here' }))).toBeNull();
    expect(parseVersionInfo(JSON.stringify({ version: '<!doctype html>' }))).toBeNull();
  });
});

describe('checkVersion', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const mockFetch = (body: string, ok = true) =>
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok, text: async () => body } as Response);

  it('does not offer an update when the shell comes back instead of version.info', async () => {
    localStorage.setItem('bantlo_installed_version', '2.5.1');
    mockFetch(SHELL);
    expect(await checkVersion()).toBeNull();
    expect(localStorage.getItem('bantlo_installed_version')).toBe('2.5.1');
    expect(localStorage.getItem('bantlo_latest_server_version')).toBeNull();
  });

  it('returns null on a non-OK response', async () => {
    mockFetch('', false);
    expect(await checkVersion()).toBeNull();
  });

  it('flags an update when the server version differs from the installed one', async () => {
    localStorage.setItem('bantlo_installed_version', '2.5.1');
    mockFetch(JSON.stringify({ version: '2.6.0' }));
    const result = await checkVersion();
    expect(result).toMatchObject({ version: '2.6.0', isUpdateAvailable: true, installed_version: '2.5.1' });
  });

  it('adopts the server version on first run without prompting', async () => {
    mockFetch(JSON.stringify({ version: '2.5.1' }));
    const result = await checkVersion();
    expect(result).toMatchObject({ version: '2.5.1', isUpdateAvailable: false });
    expect(localStorage.getItem('bantlo_installed_version')).toBe('2.5.1');
  });
});
