import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  FlatList,
  ScrollView, Dimensions } from 'react-native';
import { Check, Lock } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getInstalledApps, getCachedApps, InstalledApp } from '../services/appListService';
import { filterInstalledApps } from '../helpers/helper';
import type { CreateLimitState } from '../hooks/useCreateLimit';
import { showAlert } from './AppAlert';
import { formatHHMMtoAMPM } from '../utils/timeWindow';
import AppIcon from './AppIcon';
import BottomSheetModal from './BottomSheetModal';
import { useDayStart } from '../hooks/useDayStart';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { colors, font, radius, tabular } from '../theme';
interface PlanLimitsData {
  planCode: string;
  maxPolicies: number;
  currentPolicies: number;
  policiesRemaining: number;
  customTimers: boolean;
}

interface CreateLimitModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (state: CreateLimitState) => void;
  existingTargetKeys?: Set<string>;
  planLimits?: PlanLimitsData | null;
  // Onboarding: pick one app for the list instead of creating a limit right away.
  appOnly?: boolean;
}

const CATEGORIES = ['Social Media', 'Video Streaming', 'Gaming', 'Productivity', 'Education'];

function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.segTrack}>
      {options.map(o => (
        <TouchableOpacity
          key={o.key}
          activeOpacity={0.8}
          style={[s.segItem, value === o.key && s.segItemActive]}
          onPress={() => onChange(o.key)}
        >
          <Text style={[s.segText, value === o.key && s.segTextActive]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function CreateLimitModal({ visible, onClose, onSubmit, existingTargetKeys, planLimits, appOnly }: CreateLimitModalProps) {
  const [targetType, setTargetType] = useState<'app' | 'category' | 'website'>('app');
  const [timerType, setTimerType] = useState<'combined' | 'single' | 'clock'>('combined');
  const [createAppName, setCreateAppName] = useState('');
  const [selectedInstalledApp, setSelectedInstalledApp] = useState<InstalledApp | null>(null);
  const [appSearch, setAppSearch] = useState('');
  const [createCategory, setCreateCategory] = useState('');
  const [createWebsiteUrl, setCreateWebsiteUrl] = useState('');
  const [installedAppsList, setInstalledAppsList] = useState<InstalledApp[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [seconds, setSeconds] = useState('');
  const [singleTimerValue, setSingleTimerValue] = useState('');
  const [singleTimerUnit, setSingleTimerUnit] = useState<'seconds' | 'minutes' | 'hours'>('minutes');
  const [clockHour, setClockHour] = useState('12');
  const [clockMinute, setClockMinute] = useState('00');
  const [clockPeriod, setClockPeriod] = useState<'AM' | 'PM'>('PM');


  useEffect(() => {
    if (!visible) return;

    const cached = getCachedApps();

    if (cached) {
      setInstalledAppsList(cached);
    } else {
      loadInstalledApps();
    }
  }, [visible]);

  const loadInstalledApps = async () => {
    setLoadingApps(true);
    try {
      const apps = await getInstalledApps();
      setInstalledAppsList(apps);
    } catch {
      setInstalledAppsList([]);
    } finally {
      setLoadingApps(false);
    }
  };

  const filteredApps = React.useMemo(() => {
    const searched = filterInstalledApps(installedAppsList, appSearch);
    if (!existingTargetKeys || existingTargetKeys.size === 0) return searched;
    return searched.filter(
      app => !existingTargetKeys.has(app.packageName.trim().toLowerCase()),
    );
  }, [appSearch, installedAppsList, existingTargetKeys]);

  const resetForm = () => {
    setCreateAppName('');
    setSelectedInstalledApp(null);
    setCreateCategory('');
    setCreateWebsiteUrl('');
    setAppSearch('');
    setHours('');
    setMinutes('');
    setSeconds('');
    setSingleTimerValue('');
    setSingleTimerUnit('minutes');
    setClockHour('12');
    setClockMinute('00');
    setClockPeriod('PM');
  };

  const handleSubmit = () => {
    if (targetType === 'website' && existingTargetKeys) {
      const normalized = createWebsiteUrl.trim().toLowerCase()
        .replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/.*$/, '');
      if (existingTargetKeys.has(`website:${normalized}`)) {
        showAlert('Already added', 'A limit for this website already exists.');
        return;
      }
    }

    const state = {
      targetType, timerType, createAppName, selectedInstalledApp, appSearch,
      createCategory, createWebsiteUrl,
      hours, minutes, seconds, singleTimerValue, singleTimerUnit,
      clockHour, clockMinute, clockPeriod,
      dailyResetTimeLocal: dayStart.time,
      endTimeHHMM: '',
      endTimeDay: 'today' as const,
    };
    resetForm();
    onClose();
    onSubmit(state);
  };

  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { dayStart } = useDayStart();

  const lockedTimer = !!planLimits && !planLimits.customTimers;
  const planName = planLimits ? String(planLimits.planCode || '').charAt(0).toUpperCase() + String(planLimits.planCode || '').slice(1).toLowerCase() : '';

  return (
    <BottomSheetModal visible={visible} onRequestClose={onClose}>
        <View style={[s.sheet, { maxHeight: (Dimensions.get('window').height - keyboardHeight) * 0.92, paddingBottom: keyboardHeight ? 12 : Math.max(insets.bottom, 16) }]}>
          <View style={s.handle} />
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
            <View style={s.titleRow}>
              <Text style={s.title}>{appOnly ? 'Choose an app' : 'New limit'}</Text>
              {!appOnly && planLimits?.maxPolicies !== -1 && planLimits?.maxPolicies !== undefined && (
                <Text style={s.limitCounter}>
                  {`${planLimits.currentPolicies} of ${planLimits.maxPolicies} used`}
                </Text>
              )}
            </View>

            {appOnly ? null : (
              <>
                <Text style={s.label}>Limit for</Text>
                <Segmented
                  options={[{ key: 'app', label: 'App' }, { key: 'website', label: 'Website' }]}
                  value={targetType === 'category' ? 'app' : (targetType as 'app' | 'website')}
                  onChange={setTargetType as any}
                />
              </>
            )}

            {targetType === 'app' ? (
              <View style={s.group}>
                <TextInput
                  value={appSearch}
                  onChangeText={text => {
                    setAppSearch(text);
                    setCreateAppName('');
                    setSelectedInstalledApp(null);
                  }}
                  placeholder="Search apps"
                  style={s.input}
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={s.caption}>{`${filteredApps.length} of ${installedAppsList.length} installed apps`}</Text>
                <FlatList
                  data={filteredApps}
                  keyExtractor={item => item.packageName}
                  style={s.suggestionList}
                  nestedScrollEnabled
                  renderItem={({ item: app, index }) => (
                    <TouchableOpacity
                      style={[
                        s.suggestionItem,
                        index < filteredApps.length - 1 && s.suggestionBorder,
                        selectedInstalledApp?.packageName === app.packageName && s.suggestionItemActive,
                      ]}
                      activeOpacity={0.7}
                      onPress={() => {
                        setCreateAppName(app.packageName);
                        setAppSearch(app.appName);
                        setSelectedInstalledApp(app);
                      }}
                    >
                      <AppIcon packageName={app.packageName} name={app.appName} type="app" size={32} />
                      <Text style={s.suggestionText} numberOfLines={1}>{app.appName}</Text>
                      {selectedInstalledApp?.packageName === app.packageName ? <Check size={16} color={colors.accent} strokeWidth={1.5} /> : null}
                    </TouchableOpacity>
                  )}
                  ListHeaderComponent={loadingApps ? <Text style={s.loadingAppsText}>Loading apps</Text> : null}
                  ListEmptyComponent={!loadingApps ? <Text style={s.emptyAppsText}>No apps found</Text> : null}
                />
              </View>
            ) : targetType === 'category' ? (
              <View style={[s.group, s.categoryWrap]}>
                {CATEGORIES.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={[s.categoryChip, createCategory === cat && s.categoryChipActive]}
                    onPress={() => setCreateCategory(cat)}
                  >
                    <Text style={[s.categoryChipText, createCategory === cat && s.categoryChipTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View style={s.group}>
                <TextInput
                  value={createWebsiteUrl}
                  onChangeText={setCreateWebsiteUrl}
                  placeholder="youtube.com"
                  style={s.input}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            )}

            <Text style={[s.label, s.sectionGap]}>Daily time</Text>
            {lockedTimer ? (
              <View style={s.noteRow}>
                <Lock size={16} color={colors.textMuted} strokeWidth={1.5} />
                <Text style={s.noteText}>{`${planName} plan uses a fixed 60-minute timer. Upgrade for custom timers.`}</Text>
              </View>
            ) : (
              <>
                {appOnly ? null : (
                  <Segmented
                    options={[{ key: 'combined', label: 'Duration' }, { key: 'clock', label: 'Until a time' }]}
                    value={timerType as 'combined' | 'clock'}
                    onChange={setTimerType as any}
                  />
                )}
                {timerType === 'combined' ? (
                  <View style={[s.timeRow, s.group]}>
                    {[{ label: 'Hours', val: hours, set: setHours }, { label: 'Minutes', val: minutes, set: setMinutes }].map(f => (
                      <View key={f.label} style={s.timeBox}>
                        <Text style={s.timeLabel}>{f.label}</Text>
                        <TextInput value={f.val} onChangeText={f.set} keyboardType="number-pad" style={s.timeInput} placeholder="0" placeholderTextColor={colors.textMuted} />
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={s.group}>
                    <View style={s.timeRow}>
                      {[{ label: 'Hour', val: clockHour, set: setClockHour }, { label: 'Minute', val: clockMinute, set: setClockMinute }].map(f => (
                        <View key={f.label} style={s.timeBox}>
                          <Text style={s.timeLabel}>{f.label}</Text>
                          <TextInput value={f.val} onChangeText={f.set} keyboardType="number-pad" style={s.timeInput} />
                        </View>
                      ))}
                    </View>
                    <View style={s.group}>
                      <Segmented
                        options={[{ key: 'AM', label: 'AM' }, { key: 'PM', label: 'PM' }]}
                        value={clockPeriod as 'AM' | 'PM'}
                        onChange={setClockPeriod as any}
                      />
                    </View>
                  </View>
                )}
              </>
            )}
            <Text style={[s.caption, s.captionAfter]}>
              {`You'll be blocked once this time is used. The count starts over every day at ${formatHHMMtoAMPM(dayStart.time)}.`}
            </Text>
          </ScrollView>

          <View style={s.actions}>
            <TouchableOpacity style={[s.actionBtn, s.cancelBtn]} onPress={onClose} activeOpacity={0.85}>
              <Text style={s.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.actionBtn, s.createBtn]} onPress={handleSubmit} activeOpacity={0.85}>
              <Text style={s.createText}>{appOnly ? 'Add app' : 'Create limit'}</Text>
            </TouchableOpacity>
          </View>
        </View>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.hairline, paddingHorizontal: 20, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.hairlineStrong, marginBottom: 12 },
  content: { paddingBottom: 8 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 20 },
  title: { fontSize: 20, lineHeight: 26, fontFamily: font.medium, color: colors.text },
  limitCounter: { fontSize: 12, lineHeight: 16, fontFamily: font.mono, color: colors.textMuted, ...tabular },

  label: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, fontFamily: font.medium, marginBottom: 8 },
  sectionGap: { marginTop: 24 },
  group: { marginTop: 12 },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: font.regular, color: colors.textMuted, marginTop: 8 },
  captionAfter: { marginTop: 12 },

  segTrack: { flexDirection: 'row', backgroundColor: colors.raised, borderRadius: radius.md, padding: 3 },
  segItem: { flex: 1, height: 38, borderRadius: radius.md - 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  segItemActive: { backgroundColor: colors.card, borderColor: colors.hairline },
  segText: { color: colors.textSecondary, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  segTextActive: { color: colors.text },

  input: { height: 48, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, fontFamily: font.regular, color: colors.text, backgroundColor: colors.card },
  suggestionList: { maxHeight: 176, marginTop: 8, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, backgroundColor: colors.card },
  suggestionItem: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, paddingHorizontal: 12 },
  suggestionBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  suggestionItemActive: { backgroundColor: colors.accentSoft },
  suggestionText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 22, fontFamily: font.regular },
  loadingAppsText: { color: colors.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center', padding: 12, fontFamily: font.regular },
  emptyAppsText: { color: colors.textMuted, fontSize: 13, lineHeight: 18, fontFamily: font.regular, textAlign: 'center', paddingVertical: 12 },

  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: { borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 12, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  categoryChipActive: { borderColor: colors.text },
  categoryChipText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, fontFamily: font.medium },
  categoryChipTextActive: { color: colors.text },

  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textSecondary, fontFamily: font.regular },

  timeRow: { flexDirection: 'row', gap: 8 },
  timeBox: { flex: 1 },
  timeLabel: { color: colors.textMuted, fontSize: 12, lineHeight: 16, marginBottom: 4, fontFamily: font.regular },
  timeInput: { height: 48, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 14, backgroundColor: colors.card, color: colors.text, fontSize: 15, fontFamily: font.mono, ...tabular },

  actions: { flexDirection: 'row', gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.hairline },
  actionBtn: { flex: 1, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  createBtn: { backgroundColor: colors.accent },
  cancelText: { color: colors.text, fontFamily: font.medium, fontSize: 15 },
  createText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15 },
});
