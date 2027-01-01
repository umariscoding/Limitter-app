import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import AppIcon from '../components/AppIcon';
import CreateLimitModal from '../components/CreateLimitModal';
import TimerDial from '../components/TimerDial';
import { showAlert } from '../components/AppAlert';
import { calculateTotalSecondsFromInputs } from '../helpers/helper';
import type { CreateLimitState } from '../hooks/useCreateLimit';
import { logAnalyticsEvent } from '../services/analyticsService';
import { startAppUsageTimer } from '../services/appBlockerService';
import { preloadInstalledApps } from '../services/appListService';
import { requestRequiredPermissions, skipPermissionsOnNextHome } from '../services/permissionsService';
import { getPlanLimits, invalidatePlanCache, type PlanLimits } from '../services/planGuardService';
import { createPolicyAPI } from '../services/policyService';
import { FIXED_MINUTES, formatMinutes, GOALS, suggestLimits, TIME_CHOICES, type GoalId, type SuggestedLimit } from '../utils/onboarding';
import { colors, font, radius, tabular } from '../theme';

type Step = 'goals' | 'limits' | 'time' | 'done';

function Tick({ on }: { on: boolean }) {
  return (
    <View style={[s.tick, on && s.tickOn]}>
      {on ? <Check size={16} color={colors.onAccent} strokeWidth={2.5} /> : null}
    </View>
  );
}

function PrimaryButton({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  return (
    <TouchableOpacity style={[s.btn, s.primary]} onPress={onPress} disabled={busy} activeOpacity={0.85} accessibilityRole="button">
      {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={s.primaryText}>{label}</Text>}
    </TouchableOpacity>
  );
}

function QuietButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={s.btn} onPress={onPress} disabled={disabled} activeOpacity={0.6} accessibilityRole="button">
      <Text style={s.quietText}>{label}</Text>
    </TouchableOpacity>
  );
}

// Shown once to a new account: goals, suggested limits, permissions, done.
export default function OnboardingScreen({ onFinish }: { onFinish: () => void }) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('goals');
  const [goals, setGoals] = useState<GoalId[]>([]);
  const [plan, setPlan] = useState<PlanLimits | null>(null);
  const [limits, setLimits] = useState<SuggestedLimit[]>([]);
  const [editing, setEditing] = useState<{ packageName: string; minutes: number } | null>(null);
  const [created, setCreated] = useState<SuggestedLimit[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    logAnalyticsEvent('onboarding_started');
    preloadInstalledApps().catch(() => {});
  }, []);

  const customTimers = plan?.customTimers === true;
  const maxLimits = plan && plan.policiesRemaining >= 0 ? plan.policiesRemaining : Infinity;
  const selected = limits.filter(l => l.selected);

  // Blocks a second tap while the first is still working.
  const run = async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const skip = () => {
    if (busyRef.current) return;
    logAnalyticsEvent('onboarding_skipped', { step });
    onFinish();
  };

  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    if (busyRef.current) return true;
    if (step === 'time') { setStep('limits'); return true; }
    if (step === 'limits') { setStep('goals'); return true; }
    if (step === 'done') { onFinish(); return true; }
    return false;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []);

  const toggleGoal = (id: GoalId) =>
    setGoals(prev => (prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]));

  const showSuggestions = () => run(async () => {
    try {
      const [planLimits, apps] = await Promise.all([getPlanLimits(true), preloadInstalledApps()]);
      const remaining = planLimits.policiesRemaining >= 0 ? planLimits.policiesRemaining : Infinity;
      const next = suggestLimits(goals, apps, { customTimers: planLimits.customTimers, maxLimits: remaining });
      setPlan(planLimits);
      setLimits(next);
      setStep('limits');
      logAnalyticsEvent('onboarding_goals_chosen', { goals, suggestions: next.length });
    } catch (err: any) {
      showAlert("Couldn't load suggestions", err?.message || 'Check your connection and try again.');
    }
  });

  const hasRoom = () => {
    if (selected.length < maxLimits) return true;
    showAlert('That is all your plan includes', `Your plan includes ${maxLimits} limits. Untick one to choose another app.`);
    return false;
  };

  const toggleLimit = (limit: SuggestedLimit) => {
    if (busyRef.current || (!limit.selected && !hasRoom())) return;
    setLimits(prev => prev.map(l => (l.packageName === limit.packageName ? { ...l, selected: !l.selected } : l)));
  };

  const addApp = (state: CreateLimitState) => {
    const app = state.selectedInstalledApp;
    if (!app) {
      showAlert('No app chosen', 'Please pick an app from the list.');
      return;
    }
    const minutes = customTimers ? Math.round(calculateTotalSecondsFromInputs(state) / 60) : FIXED_MINUTES;
    if (!Number.isFinite(minutes) || minutes < 1) {
      showAlert('No time set', 'Please enter at least 1 minute.');
      return;
    }
    setLimits(prev => [
      ...prev.filter(l => l.packageName !== app.packageName),
      { packageName: app.packageName, appName: app.appName, reason: 'Your choice', minutes, selected: true },
    ]);
  };

  const saveTime = () => {
    if (!editing) return;
    setLimits(prev => prev.map(l => (l.packageName === editing.packageName ? { ...l, minutes: editing.minutes } : l)));
    setStep('limits');
  };

  const createLimits = () => run(async () => {
    // Limits can't work without these, so ask first, with the usual prompts.
    await requestRequiredPermissions().catch(err => console.warn('[Onboarding] permissions failed:', err));

    skipPermissionsOnNextHome();

    const done: SuggestedLimit[] = [];
    let failure = '';
    for (const limit of selected) {
      try {
        await createPolicyAPI({
          type: 'app',
          targetKey: limit.packageName,
          targetLabel: limit.appName,
          dailyLimitMinutes: limit.minutes,
          scope: 'account',
        });
      } catch (err: any) {
        const message = String(err?.message || '');
        // Already saved by an earlier attempt whose answer got lost.
        if (!message.includes('already exists')) {
          failure = message || 'Check your connection and try again.';
          continue;
        }
      }
      done.push(limit);
      // Home starts the timers again when it opens, so a failure here isn't final.
      await startAppUsageTimer(limit.packageName, limit.appName, limit.minutes * 60);
    }
    invalidatePlanCache();

    if (done.length === 0) {
      showAlert("Couldn't set your limits", failure);
      return;
    }
    if (failure) {
      showAlert('Some limits were not set', `${failure}\n\nYou can add them from Home.`);
    }
    logAnalyticsEvent('onboarding_completed', { limits: done.length });
    setCreated(done);
    setStep('done');
  });

  const footer = (children: React.ReactNode) => (
    <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>{children}</View>
  );
  const editingApp = editing ? limits.find(l => l.packageName === editing.packageName) : undefined;

  return (
    <View style={s.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <ScrollView key={step} contentContainerStyle={[s.content, { paddingTop: insets.top + 24 }]} showsVerticalScrollIndicator={false}>
        {step === 'goals' ? (
          <>
            <Text style={s.title}>What would you like to cut down on?</Text>
            <Text style={s.intro}>Pick as many as you like. We'll suggest a few limits to start with.</Text>
            <View style={s.list}>
              {GOALS.map(goal => {
                const on = goals.includes(goal.id);
                return (
                  <TouchableOpacity
                    key={goal.id}
                    style={[s.row, on && s.rowOn]}
                    onPress={() => toggleGoal(goal.id)}
                    activeOpacity={0.8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <View style={s.rowText}>
                      <Text style={s.rowTitle}>{goal.label}</Text>
                      <Text style={s.rowHint}>{goal.hint}</Text>
                    </View>
                    <Tick on={on} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}

        {step === 'limits' ? (
          <>
            <Text style={s.title}>{limits.length > 0 ? "Here's a good place to start" : 'Choose your first app'}</Text>
            <Text style={s.intro}>
              {limits.length === 0
                ? "We didn't find a common app for your goals on this phone. Pick the one you'd like to use less."
                : customTimers
                  ? "Based on your goals and the apps on your phone. Tap a time to change it, or untick what you don't want."
                  : "Based on your goals and the apps on your phone. Untick any you don't want."}
            </Text>
            <View style={s.list}>
              {limits.map(limit => (
                <View key={limit.packageName} style={[s.row, limit.selected && s.rowOn]}>
                  <TouchableOpacity
                    style={s.rowMain}
                    onPress={() => toggleLimit(limit)}
                    activeOpacity={0.8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: limit.selected }}
                  >
                    <Tick on={limit.selected} />
                    <AppIcon packageName={limit.packageName} name={limit.appName} size={40} />
                    <View style={s.rowText}>
                      <Text style={s.rowTitle} numberOfLines={1}>{limit.appName}</Text>
                      <Text style={s.rowHint} numberOfLines={1}>{limit.reason}</Text>
                    </View>
                  </TouchableOpacity>
                  {customTimers ? (
                    <TouchableOpacity
                      style={s.timeBtn}
                      disabled={busy}
                      onPress={() => { setEditing({ packageName: limit.packageName, minutes: limit.minutes }); setStep('time'); }}
                      accessibilityRole="button"
                      accessibilityLabel={`Change the time for ${limit.appName}`}
                    >
                      <Text style={s.time}>{formatMinutes(limit.minutes)}</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={s.time}>{`${formatMinutes(limit.minutes)} a day`}</Text>
                  )}
                </View>
              ))}
            </View>
            <TouchableOpacity
              style={[s.btn, s.secondary]}
              disabled={busy}
              onPress={() => { if (hasRoom()) setPicking(true); }}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Text style={s.secondaryText}>{limits.length > 0 ? 'Choose a different app' : 'Choose an app'}</Text>
            </TouchableOpacity>
            <Text style={s.note}>
              {'When the time is up, the app is blocked until your next day starts.'}
              {plan && plan.maxPolicies > 0
                ? ` Your plan includes ${plan.maxPolicies} limits${customTimers ? '' : ' of 1 hour each'}.`
                : ''}
            </Text>
          </>
        ) : null}

        {step === 'time' && editing && editingApp ? (
          <>
            <View style={s.appHeader}>
              <AppIcon packageName={editingApp.packageName} name={editingApp.appName} size={48} />
              <Text style={[s.title, s.flex]} numberOfLines={2}>{editingApp.appName}</Text>
            </View>
            <Text style={[s.intro, s.gap]}>How long do you want each day?</Text>
            <Text style={s.bigTime}>{formatMinutes(editing.minutes)}</Text>
            <Text style={s.bigTimeCaption}>a day</Text>
            <View style={s.grid}>
              {TIME_CHOICES.map(minutes => {
                const on = editing.minutes === minutes;
                return (
                  <TouchableOpacity
                    key={minutes}
                    style={[s.choice, on && s.choiceOn]}
                    onPress={() => setEditing({ ...editing, minutes })}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text style={[s.time, on && s.choiceTextOn]}>{formatMinutes(minutes)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={s.note}>Not sure? Start with a time that feels easy. You can lower it later.</Text>
          </>
        ) : null}

        {step === 'done' ? (
          <View style={s.done}>
            <TimerDial fraction={1} state="ok" size={232}>
              <Check size={72} color={colors.accent} strokeWidth={1.75} />
            </TimerDial>
            <Text style={[s.title, s.centered, s.doneTitle]}>
              {created.length === 1 ? 'Congratulations, your first limit is set' : 'Congratulations, your first limits are set'}
            </Text>
            <Text style={[s.intro, s.centered]}>You've taken the hardest step. Limitter keeps count from here.</Text>
            <View style={s.summary}>
              {created.map((limit, i) => (
                <View key={limit.packageName} style={[s.summaryRow, i > 0 && s.summaryLine]}>
                  <Text style={[s.rowTitle, s.flex]} numberOfLines={1}>{limit.appName}</Text>
                  <Text style={[s.time, s.summaryTime]}>{`${formatMinutes(limit.minutes)} a day`}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>

      {step === 'goals' ? footer(
        <>
          <PrimaryButton label="See my suggestions" onPress={showSuggestions} busy={busy} />
          <QuietButton label="Skip for now" onPress={skip} disabled={busy} />
        </>,
      ) : null}
      {step === 'limits' ? footer(
        <>
          {selected.length > 0 ? (
            <PrimaryButton
              label={selected.length === 1 ? 'Set 1 limit' : `Set ${selected.length} limits`}
              onPress={createLimits}
              busy={busy}
            />
          ) : null}
          <QuietButton label="No thanks, I'll do it later" onPress={skip} disabled={busy} />
        </>,
      ) : null}
      {step === 'time' ? footer(
        <>
          <PrimaryButton label="Save time" onPress={saveTime} />
          <QuietButton label="Cancel" onPress={() => setStep('limits')} />
        </>,
      ) : null}
      {step === 'done' ? footer(<PrimaryButton label="Go to Home" onPress={onFinish} />) : null}

      <CreateLimitModal
        visible={picking}
        appOnly
        onClose={() => setPicking(false)}
        onSubmit={addApp}
        existingTargetKeys={new Set(limits.map(l => l.packageName.toLowerCase()))}
        planLimits={plan}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingBottom: 24 },
  flex: { flex: 1 },
  gap: { marginTop: 16 },
  centered: { textAlign: 'center' },

  title: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  intro: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginTop: 8 },
  note: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: 16 },

  list: { marginTop: 24, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.card },
  rowOn: { backgroundColor: colors.accentSoft, borderColor: colors.accentLine },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  rowHint: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  tick: { width: 24, height: 24, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.accent, borderColor: colors.accent },

  time: { fontFamily: font.monoMedium, fontSize: 14, lineHeight: 20, color: colors.text, ...tabular },
  timeBtn: { minWidth: 72, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card },

  appHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bigTime: { fontFamily: font.monoMedium, fontSize: 64, lineHeight: 72, color: colors.text, textAlign: 'center', marginTop: 40, ...tabular },
  bigTimeCaption: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginTop: 40 },
  choice: { width: '31.5%', minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card },
  choiceOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  choiceTextOn: { color: colors.onAccent },

  done: { alignItems: 'center', paddingTop: 16 },
  doneTitle: { marginTop: 32 },
  summary: { alignSelf: 'stretch', marginTop: 28, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.card },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16 },
  summaryLine: { borderTopWidth: 1, borderTopColor: colors.hairline },
  summaryTime: { color: colors.textSecondary },

  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 4 },
  btn: { minHeight: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primary: { backgroundColor: colors.accent },
  primaryText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
  secondary: { marginTop: 10, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card },
  secondaryText: { fontFamily: font.medium, fontSize: 15, color: colors.text },
  quietText: { fontFamily: font.medium, fontSize: 15, color: colors.textSecondary },
});
