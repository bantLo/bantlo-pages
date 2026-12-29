import { useEffect } from 'react';

const INSTALLED_VERSION_KEY = 'bantlo_installed_version';
const LATEST_VERSION_KEY = 'bantlo_latest_server_version';

// A version is digits separated by dots, e.g. 2.5.1. Anything else is not a
// version file: the host answers unknown paths with index.html, and the
// service worker used to do the same when offline, so the body can be a whole
// HTML document. Treating that as a version string produced an update prompt
// whose "version" was the page source.
const VERSION_PATTERN = /^\d+(\.\d+)*$/;

export interface VersionInfo {
  version: string;
  message?: string;
  published_at?: string;
  [key: string]: unknown;
}

/**
 * Parse the body of version.info. Returns null when the body is not a
 * recognisable version payload, so callers treat it as "no answer" rather
 * than as a new release.
 */
export function parseVersionInfo(text: string): VersionInfo | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(trimmed);
      if (data && typeof data.version === 'string' && VERSION_PATTERN.test(data.version.trim())) {
        return { ...data, version: data.version.trim() };
      }
    } catch {
      // fall through: malformed JSON is not a version payload
    }
    return null;
  }

  // Legacy plain-text form: the file holds only the version number.
  return VERSION_PATTERN.test(trimmed) ? { version: trimmed } : null;
}

export async function checkVersion() {
  try {
    // 1. Direct fetch from deployment site with cache-busting timestamp
    const fetchUrl = `/version.info?t=${Date.now()}`;
    const response = await fetch(fetchUrl, { cache: 'no-store' });
    if (!response.ok) return null;

    const parsed = parseVersionInfo(await response.text());
    if (!parsed) {
      console.warn('[Version Poller] version.info did not contain a version; ignoring');
      return null;
    }
    const latestData: any = parsed;

    // 2. Identify what is currently "Installed" (Actually running in memory)
    let installedVersion = localStorage.getItem(INSTALLED_VERSION_KEY);
    
    // 3. First-run initialization: If no "installed" record exists, we are running the server's version.
    if (!installedVersion) {
      localStorage.setItem(INSTALLED_VERSION_KEY, latestData.version);
      installedVersion = latestData.version;
    }

    // 4. Update the "Latest Seen" record (always update this so the UI can compare)
    localStorage.setItem(LATEST_VERSION_KEY, JSON.stringify(latestData));

    // 5. Compare and Status logic - IMMEDIATELY TRIGGER IF VERSION MISMATCH
    if (installedVersion !== latestData.version) {
      console.log(`[Version Sync] NEW VERSION DETECTED: Installed=${installedVersion}, Server=${latestData.version}`);
      latestData.isUpdateAvailable = true;
    } else {
      latestData.isUpdateAvailable = false;
    }
    
    latestData.installed_version = installedVersion;
    return latestData;
  } catch (error) {
    console.warn('[Version Poller] Check failed:', error);
    return null;
  }
}

export function forceCacheUpdate() {
  // 1. Mark the latest seen version as officially "Installed" BEFORE reload
  const latestRaw = localStorage.getItem(LATEST_VERSION_KEY);
  if (latestRaw) {
    try {
      const latest = JSON.parse(latestRaw);
      localStorage.setItem(INSTALLED_VERSION_KEY, latest.version);
    } catch (e) {
      // Fallback if parsing fails
    }
  }

  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    console.log('[Version Sync] Signalling SW to flush shell caches...');
    navigator.serviceWorker.controller.postMessage({ type: 'FORCE_UPDATE' });
  } else {
    caches.keys().then((names) => {
      for (let name of names) caches.delete(name);
    }).then(() => {
      window.location.reload();
    });
  }
}

// React Hook hook for auto initialization
export function useVersionChecker() {
  useEffect(() => {
    checkVersion();
  }, []);
}
