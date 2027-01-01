import { NativeModules } from 'react-native';

const { AppListModule } = NativeModules;

export interface InstalledApp {
  packageName: string;
  appName: string;
  icon?: string;
  isGame?: boolean;
}

let cachedApps: InstalledApp[] | null = null;

export const getInstalledApps = async (): Promise<InstalledApp[]> => {
  try {
    if (AppListModule?.getInstalledApps) {
      const apps = await AppListModule.getInstalledApps();
      const normalized = (Array.isArray(apps) ? apps : []).map((app: any) => ({
        appName: app?.appName || app?.name || '',
        packageName: app?.packageName || app?.package || '',
        isGame: app?.isGame === true,
      }));

      const validApps = normalized.filter(
        (app: InstalledApp) => app.appName.length > 0 && app.packageName.length > 0
      );

      return validApps;
    }

    return [];
  } catch {
    return [];
  }
};

export const getCachedApps = (): InstalledApp[] | null => cachedApps;

export const preloadInstalledApps = async (): Promise<InstalledApp[]> => {
  if (cachedApps) return cachedApps;
  const apps = await getInstalledApps();
  cachedApps = apps;
  return apps;
};

const iconCache = new Map<string, string | null>();
const iconInflight = new Map<string, Promise<string | null>>();

/** Lazily loads one app's icon as a data URI. Cached, de-duplicated, null if unavailable. */
export const getAppIcon = (packageName: string): Promise<string | null> => {
  if (!packageName || !AppListModule?.getAppIcon) return Promise.resolve(null);
  if (iconCache.has(packageName)) return Promise.resolve(iconCache.get(packageName) ?? null);
  const pending = iconInflight.get(packageName);
  if (pending) return pending;
  const p = Promise.resolve()
    .then(() => AppListModule.getAppIcon(packageName))
    .then((icon: string | null) => { iconCache.set(packageName, icon ?? null); return icon ?? null; })
    .catch(() => { iconCache.set(packageName, null); return null; })
    .finally(() => { iconInflight.delete(packageName); });
  iconInflight.set(packageName, p);
  return p;
};

export const getCachedAppIcon = (packageName: string): string | null | undefined => iconCache.get(packageName);
