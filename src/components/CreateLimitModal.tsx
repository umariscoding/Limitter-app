import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  FlatList,
} from 'react-native';
import { getInstalledApps, getCachedApps, InstalledApp } from '../services/appListService';
import { filterInstalledApps } from '../helpers/helper';
import type { CreateLimitState } from '../hooks/useCreateLimit';
import { showAlert } from './AppAlert';
import TimeOfDayPicker from './TimeOfDayPicker';
import { formatHHMMtoAMPM } from '../utils/timeWindow';
import AppIcon from './AppIcon';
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
}

const CATEGORIES = ['Social Media', 'Video Streaming', 'Gaming', 'Productivity', 'Education'];

export default function CreateLimitModal({ visible, onClose, onSubmit, existingTargetKeys, planLimits }: CreateLimitModalProps) {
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
  const [endTime, setEndTime] = useState('00:00');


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
    setEndTime('00:00');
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
      dailyResetTimeLocal: endTime,
      endTimeHHMM: '',
      endTimeDay: 'today' as const,
    };
    resetForm();
    onClose();
    onSubmit(state);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.card}>
          <View style={s.titleRow}>
            <Text style={s.title}>Create Limit</Text>
            {planLimits?.maxPolicies !== -1 && planLimits?.maxPolicies !== undefined && (
              <Text style={s.limitCounter}>
                {planLimits.currentPolicies}/{planLimits.maxPolicies}
              </Text>
            )}
          </View>
          <Text style={s.subTitle}>Target type</Text>
          <View style={s.selectorRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[s.selectorBtn, targetType === 'app' && s.selectorBtnActive]}
              onPress={() => setTargetType('app')}
            >
              <Text style={[s.selectorBtnText, targetType === 'app' && s.selectorBtnTextActive]}>App</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[s.selectorBtn, targetType === 'website' && s.selectorBtnActive]}
              onPress={() => setTargetType('website')}
            >
              <Text style={[s.selectorBtnText, targetType === 'website' && s.selectorBtnTextActive]}>Website</Text>
            </TouchableOpacity>
          </View>

          {targetType === 'app' ? (
            <>
              <TextInput
                value={appSearch}
                onChangeText={text => {
                  setAppSearch(text);
                  setCreateAppName('');
                  setSelectedInstalledApp(null);
                }}
                placeholder="Search app (e.g. instagram)"
                style={s.input}
                placeholderTextColor={colors.textMuted}
              />
              <Text style={s.availableText}>
                Showing {filteredApps.length} of {installedAppsList.length} installed apps
              </Text>
              <FlatList
                data={filteredApps}
                keyExtractor={item => item.packageName}
                style={s.suggestionList}
                nestedScrollEnabled
                renderItem={({ item: app }) => (
                  <TouchableOpacity
                    style={[s.suggestionItem, selectedInstalledApp?.packageName === app.packageName && s.suggestionItemActive]}
                    activeOpacity={0.7}
                    onPress={() => {
                      setCreateAppName(app.packageName);
                      setAppSearch(app.appName);
                      setSelectedInstalledApp(app);
                    }}
                  >
                    <AppIcon packageName={app.packageName} name={app.appName} type="app" size={32} />
                    <Text style={s.suggestionText} numberOfLines={1}>{app.appName}</Text>
                  </TouchableOpacity>
                )}
                ListHeaderComponent={loadingApps ? <Text style={s.loadingAppsText}>Loading apps…</Text> : null}
                ListEmptyComponent={!loadingApps ? <Text style={s.emptyAppsText}>No apps found</Text> : null}
              />
            </>
          ) : targetType === 'category' ? (
            <View style={s.categoryWrap}>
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
            <>
              <TextInput
                value={createWebsiteUrl}
                onChangeText={setCreateWebsiteUrl}
                placeholder="Website URL (e.g. youtube.com)"
                style={s.input}
                autoCapitalize="none"
                autoCorrect={false}
                placeholderTextColor={colors.textMuted}
              />
            </>
          )}

          <Text style={s.subTitle}>Timer type</Text>
          {planLimits && !planLimits.customTimers && (
            <View style={s.planRestrictionBanner}>
              <Text style={s.planRestrictionText}>
                {planLimits.planCode.toUpperCase()} plan: fixed 60-minute timer only. Upgrade for custom timers.
              </Text>
            </View>
          )}
          {(!planLimits || planLimits.customTimers) && (
            <View style={s.selectorRow}>
              {(['combined', 'clock'] as const).map(t => (
                <TouchableOpacity
                  key={t}
                  style={[s.selectorBtn, timerType === t && s.selectorBtnActive]}
                  onPress={() => setTimerType(t)}
                >
                  <Text style={[s.selectorBtnText, timerType === t && s.selectorBtnTextActive]}>
                    {t === 'combined' ? 'Duration' : 'Schedule time'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {planLimits && !planLimits.customTimers ? null : timerType === 'combined' ? (
            <View style={s.timeRow}>
              {[{ label: 'Hours', val: hours, set: setHours }, { label: 'Minutes', val: minutes, set: setMinutes }].map(f => (
                <View key={f.label} style={s.timeBox}>
                  <Text style={s.timeLabel}>{f.label}</Text>
                  <TextInput value={f.val} onChangeText={f.set} keyboardType="number-pad" style={s.timeInput} placeholder="0" placeholderTextColor={colors.textMuted} />
                </View>
              ))}
            </View>
          ) : (
            <>
              <View style={s.timeRow}>
                {[{ label: 'HH', val: clockHour, set: setClockHour }, { label: 'MM', val: clockMinute, set: setClockMinute }].map(f => (
                  <View key={f.label} style={s.timeBox}>
                    <Text style={s.timeLabel}>{f.label}</Text>
                    <TextInput value={f.val} onChangeText={f.set} keyboardType="number-pad" style={s.timeInput} />
                  </View>
                ))}
              </View>
              <View style={s.selectorRow}>
                {(['AM', 'PM'] as const).map(period => (
                  <TouchableOpacity key={period} style={[s.selectorBtn, clockPeriod === period && s.selectorBtnActive]} onPress={() => setClockPeriod(period)}>
                    <Text style={[s.selectorBtnText, clockPeriod === period && s.selectorBtnTextActive]}>{period}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          <Text style={s.endTimeHelp}>You'll be blocked after this limit</Text>
          <Text style={s.subTitle}>Reset time</Text>
          <Text style={s.endTimeHelp}>Your limit resets daily at this time. Currently set to {formatHHMMtoAMPM(endTime)}.</Text>
          <TimeOfDayPicker
            value={endTime}
            onChange={setEndTime}
            format="12h"
            showNextPreview={false}
          />
          <View style={{ height: 16 }} />

          {/* <View style={s.targetBox}>
            <Text style={s.targetText}>
              {targetType === 'app' ? (selectedInstalledApp?.appName || appSearch || 'No app selected')
                : targetType === 'category' ? createCategory || 'No category selected'
                  : createWebsiteUrl || 'No website selected'}
            </Text>
          </View> */}

          <View style={s.actions}>
            <TouchableOpacity style={[s.actionBtn, s.cancelBtn]} onPress={onClose} activeOpacity={0.85}>
              <Text style={s.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.actionBtn, s.createBtn]} onPress={handleSubmit} activeOpacity={0.85}>
              <Text style={s.createText}>Create</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', paddingHorizontal: 20 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: 20 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 17, lineHeight: 24, fontFamily: font.semibold, color: colors.text },
  limitCounter: { fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.textMuted, ...tabular },
  planRestrictionBanner: { backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningLine, borderRadius: radius.md, padding: 12, marginBottom: 12 },
  planRestrictionText: { fontSize: 13, lineHeight: 18, color: colors.warning, fontFamily: font.regular },
  subTitle: { fontSize: 14, lineHeight: 20, color: colors.text, fontFamily: font.medium, marginBottom: 8, marginTop: 4 },
  endTimeHelp: { fontSize: 12, lineHeight: 16, fontFamily: font.regular, color: colors.textMuted, marginBottom: 8 },
  selectorRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  selectorBtn: { flex: 1, height: 40, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  selectorBtnActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  selectorBtnText: { color: colors.textSecondary, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  selectorBtnTextActive: { color: colors.accent },
  input: { height: 44, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 12, fontSize: 15, fontFamily: font.regular, color: colors.text, marginBottom: 8, backgroundColor: colors.raised },
  availableText: { color: colors.textMuted, fontSize: 12, lineHeight: 16, fontFamily: font.regular, marginBottom: 8 },
  suggestionList: { maxHeight: 180, marginBottom: 12, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, backgroundColor: colors.card },
  suggestionItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  suggestionItemActive: { backgroundColor: colors.accentSoft },
  suggestionText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 22, fontFamily: font.regular },
  loadingAppsText: { color: colors.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center', padding: 12, fontFamily: font.regular },
  emptyAppsText: { color: colors.textMuted, fontSize: 13, lineHeight: 18, fontFamily: font.regular, textAlign: 'center', paddingVertical: 12 },
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  categoryChip: { borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.raised },
  categoryChipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  categoryChipText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, fontFamily: font.medium },
  categoryChipTextActive: { color: colors.accent },
  timeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  timeBox: { flex: 1 },
  timeLabel: { color: colors.textMuted, fontSize: 12, lineHeight: 16, marginBottom: 4, fontFamily: font.regular },
  timeInput: { height: 44, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.raised, color: colors.text, fontSize: 15, fontFamily: font.regular, ...tabular },
  targetBox: { borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 10, backgroundColor: colors.raised },
  targetText: { color: colors.text, fontSize: 13, fontFamily: font.medium },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: { flex: 1, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  createBtn: { backgroundColor: colors.accent },
  cancelText: { color: colors.text, fontFamily: font.medium, fontSize: 15 },
  createText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15 },
});
