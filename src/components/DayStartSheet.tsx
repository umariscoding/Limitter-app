import React, { useEffect, useState } from "react";
import { ActivityIndicator, Dimensions, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import BottomSheetModal from "./BottomSheetModal";
import { showAlert } from "./AppAlert";
import { useDayStart } from "../hooks/useDayStart";
import { saveDayStart } from "../services/dayStartService";
import { formatAbsolute, formatHHMMtoAMPM, nextResetTimestamp } from "../utils/timeWindow";
import { friendlyAuthMessage } from "../auth/authErrors";
import { colors, font, radius } from "../theme";

interface Props {
  visible: boolean;
  onClose: () => void;
}

// 12 AM to 7 AM covers when a day realistically rolls over.
const OPTIONS = Array.from({ length: 8 }, (_, h) => ({
  value: `${String(h).padStart(2, "0")}:00`,
  label: `${h === 0 ? 12 : h} AM`,
}));

// 4 per row: screen width minus the 20px sheet padding and three 8px gaps.
const CHIP_W = Math.floor((Dimensions.get("window").width - 40 - 24) / 4);

export default function DayStartSheet({ visible, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { dayStart } = useDayStart();
  const current = dayStart.pendingTime || dayStart.time;
  const [selected, setSelected] = useState(current);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setSelected(current);
  }, [visible, current]);

  const locked = dayStart.nextChangeAllowedAtMs !== null;
  const unchanged = selected === current;
  const startsAt = formatAbsolute(nextResetTimestamp(dayStart.time));

  const doSave = async () => {
    setSaving(true);
    try {
      await saveDayStart(selected);
      onClose();
    } catch (err: any) {
      showAlert("Couldn't save", friendlyAuthMessage(err, "Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const confirm = () => {
    showAlert(
      "Change when your day starts?",
      `Your limits will reset every day at ${formatHHMMtoAMPM(selected)}, starting ${startsAt}. You won't be able to change it again for 24 hours.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Change", onPress: doSave },
      ],
    );
  };

  return (
    <BottomSheetModal visible={visible} onRequestClose={onClose} dismissable={!saving}>
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.handle} />
        <Text style={s.title}>Day starts at</Text>
        <Text style={s.body}>
          Every limit starts over at this time each day, and anything locked opens again then.
        </Text>

        <View style={s.grid}>
          {OPTIONS.map((o) => {
            const active = o.value === selected;
            return (
              <TouchableOpacity
                key={o.value}
                style={[s.chip, { width: CHIP_W }, active && s.chipActive]}
                onPress={() => setSelected(o.value)}
                disabled={locked || saving}
                activeOpacity={0.8}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{o.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={s.note}>
          {dayStart.pendingTime && dayStart.pendingEffectiveAtMs
            ? `Changing to ${formatHHMMtoAMPM(dayStart.pendingTime)}, starting ${formatAbsolute(dayStart.pendingEffectiveAtMs)}.`
            : `Now ${formatHHMMtoAMPM(dayStart.time)}.`}
          {locked && dayStart.nextChangeAllowedAtMs
            ? ` You can change it again ${formatAbsolute(dayStart.nextChangeAllowedAtMs)}.`
            : " A change starts at your next reset and can't be changed again for 24 hours."}
        </Text>

        <View style={s.actions}>
          <TouchableOpacity style={[s.btn, s.btnSecondary]} onPress={onClose} disabled={saving} activeOpacity={0.85}>
            <Text style={s.btnSecondaryText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.btn, s.btnPrimary, (locked || unchanged) && s.btnOff]}
            onPress={confirm}
            disabled={locked || unchanged || saving}
            activeOpacity={0.85}
          >
            {saving ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={s.btnPrimaryText}>Save</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.hairline,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.hairlineStrong, marginBottom: 16 },
  title: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  body: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 20 },
  chip: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: colors.card, borderColor: colors.accent },
  chipText: { fontFamily: font.mono, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  chipTextActive: { fontFamily: font.monoMedium, color: colors.text },
  note: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted, marginTop: 16 },
  actions: { flexDirection: "row", gap: 12, marginTop: 20 },
  btn: { flex: 1, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  btnSecondary: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  btnSecondaryText: { fontFamily: font.medium, fontSize: 15, color: colors.text },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
  btnOff: { opacity: 0.4 },
});
