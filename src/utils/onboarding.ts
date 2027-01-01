import type { InstalledApp } from '../services/appListService';

export type GoalId = 'social' | 'video' | 'games' | 'focus' | 'all';

export const GOALS: { id: GoalId; label: string; hint: string }[] = [
  { id: 'social', label: 'Social media', hint: 'Instagram, TikTok, Facebook' },
  { id: 'video', label: 'Videos and streaming', hint: 'YouTube, Netflix' },
  { id: 'games', label: 'Games', hint: 'The games on your phone' },
  { id: 'focus', label: 'Focus at work or study', hint: 'The apps that interrupt you most' },
  { id: 'all', label: 'Less screen time overall', hint: 'A light limit on a few apps' },
];

export interface SuggestedLimit {
  packageName: string;
  appName: string;
  reason: string;
  minutes: number;
  selected: boolean;
}

export const FIXED_MINUTES = 60; // plans without custom timers
export const TIME_CHOICES = [15, 30, 45, 60, 90, 120];
export const MAX_SUGGESTIONS = 3;
const PRESELECTED = 2;
const GAME_MINUTES = 30;
const NEW_ACCOUNT_MS = 7 * 24 * 60 * 60 * 1000;

// Package name and the daily minutes suggested where the plan allows custom times.
// Listed most used first. Messaging and work apps are left out on purpose.
type Entry = [packageName: string, minutes: number];
const INSTAGRAM: Entry = ['com.instagram.android', 30];
const TIKTOK: Entry[] = [['com.zhiliaoapp.musically', 30], ['com.ss.android.ugc.trill', 30]];
const YOUTUBE: Entry = ['com.google.android.youtube', 45];
const FACEBOOK: Entry = ['com.facebook.katana', 30];
const X: Entry = ['com.twitter.android', 30];
const SNAPCHAT: Entry = ['com.snapchat.android', 30];
const REDDIT: Entry = ['com.reddit.frontpage', 30];

const APPS_FOR: Record<Exclude<GoalId, 'games'>, Entry[]> = {
  social: [
    INSTAGRAM, ...TIKTOK, FACEBOOK, SNAPCHAT, X, REDDIT,
    ['com.instagram.barcelona', 30], ['com.pinterest', 30],
  ],
  video: [
    YOUTUBE, ['com.netflix.mediaclient', 60], ...TIKTOK, ['com.amazon.avod.thirdpartyclient', 60],
    ['com.disney.disneyplus', 60], ['tv.twitch.android.app', 45],
  ],
  focus: [INSTAGRAM, ...TIKTOK, YOUTUBE, X, REDDIT, FACEBOOK, SNAPCHAT],
  all: [YOUTUBE, INSTAGRAM, ...TIKTOK, FACEBOOK, SNAPCHAT, ['com.netflix.mediaclient', 60], X, REDDIT],
};

// Suggests only apps that are on the phone. Takes one app per chosen goal in turn,
// so every goal is covered before any goal gets a second app.
export function suggestLimits(
  goals: GoalId[],
  installed: InstalledApp[],
  opts: { customTimers: boolean; maxLimits: number },
): SuggestedLimit[] {
  const byPackage = new Map(installed.map(a => [a.packageName, a]));
  const chosen: GoalId[] = goals.length > 0 ? goals : ['all'];
  const queues = chosen.map(goal => ({
    reason: GOALS.find(g => g.id === goal)!.label,
    entries: goal === 'games'
      ? installed.filter(a => a.isGame).map((a): Entry => [a.packageName, GAME_MINUTES])
      : APPS_FOR[goal].filter(([pkg]) => byPackage.has(pkg)),
  }));

  const max = Math.max(0, Math.min(MAX_SUGGESTIONS, opts.maxLimits));
  const used = new Set<string>();
  const result: SuggestedLimit[] = [];
  while (result.length < max && queues.some(q => q.entries.length > 0)) {
    for (const q of queues) {
      while (q.entries.length > 0 && used.has(q.entries[0][0])) q.entries.shift();
      const entry = q.entries.shift();
      if (!entry || result.length >= max) continue;
      used.add(entry[0]);
      result.push({
        packageName: entry[0],
        appName: byPackage.get(entry[0])!.appName,
        reason: q.reason,
        minutes: opts.customTimers ? entry[1] : FIXED_MINUTES,
        selected: result.length < PRESELECTED,
      });
    }
  }
  return result;
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function isNewAccount(createdAtMs: number | null | undefined, nowMs = Date.now()): boolean {
  return typeof createdAtMs === 'number' && nowMs - createdAtMs < NEW_ACCOUNT_MS;
}

// Firestore timestamps arrive as {_seconds, _nanoseconds}.
export function timestampToMs(value: any): number | null {
  const seconds = value?._seconds ?? value?.seconds;
  if (typeof seconds === 'number') return seconds * 1000;
  const parsed = typeof value === 'string' || typeof value === 'number' ? new Date(value).getTime() : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}
