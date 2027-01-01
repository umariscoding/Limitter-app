import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  Keyboard,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Check, X, Zap, ShieldCheck, ChevronRight } from 'lucide-react-native';
import { subscriptionPlans } from '../data/appData';
import { useUser } from '../context/UserContext';
import { useBilling, PlanCode, BillingCycle } from '../hooks/useBilling';
import { logAnalyticsEvent } from '../services/analyticsService';
import { normalizePlan } from '../utils/planRules';
import SideDrawer from '../components/SideDrawer';
import BackButton from '../components/BackButton';
import { showAlert } from '../components/AppAlert';
import { colors, font, radius, tabular } from '../theme';

const USER_CANCEL_CODES = new Set(['E_USER_CANCELLED', 'E_USER_CANCELED']);

const mapPlanIdToUserPlan = (planId: string): PlanCode => {
  if (planId === '4') return 'ultra_elite';
  if (planId === '3') return 'elite';
  if (planId === '2') return 'pro';
  return 'free';
};

const planIdForUserPlan = (plan: string): string => {
  const normalized = normalizePlan(plan);
  if (normalized === 'ultra_elite') return '4';
  if (normalized === 'elite') return '3';
  if (normalized === 'pro') return '2';
  return '1';
};

// Presentation only: splits a price label such as "$4.99 / mo" into the figure
// and its period so the figure can be set large. The text itself is unchanged.
const splitPrice = (label: string): { amount: string; period: string } => {
  label = String(label ?? '');
  const i = label.indexOf(' / ');
  if (i < 0) return { amount: label, period: '' };
  return { amount: label.slice(0, i), period: label.slice(i + 1) };
};

export default function SubscriptionPlansScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user } = useUser();
  const { buyPlan, connected } = useBilling();
  const currentUserPlan = normalizePlan(user?.plan);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState(planIdForUserPlan(user?.plan || ''));
  const [cycleByPlan, setCycleByPlan] = useState<Record<string, BillingCycle>>({
    '2': 'monthly',
    '3': 'monthly',
    '4': 'monthly',
  });
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => { logAnalyticsEvent('plans_viewed'); }, []);

  const selectedPlan =
    subscriptionPlans.find(p => p.id === selectedPlanId) || subscriptionPlans[1];
  const isCurrentPlan = normalizePlan(selectedPlan.name) === currentUserPlan;
  const selectedCycle: BillingCycle = cycleByPlan[selectedPlanId] || 'monthly';

  const priceLabelFor = (plan: typeof subscriptionPlans[number], cycle: BillingCycle) => {
    if (!plan.supportsCycle) return plan.priceLabel;
    return cycle === 'yearly' ? plan.yearlyLabel : plan.monthlyLabel;
  };

  const handleConfirmPay = async () => {
    Keyboard.dismiss();
    const newPlan = mapPlanIdToUserPlan(selectedPlanId);
    if (newPlan === currentUserPlan) {
      showAlert('Already active', `You are already on the ${selectedPlan.name} plan.`);
      return;
    }
    if (newPlan === 'free') {
      showAlert('Manage in Play Store', 'To downgrade to Free, cancel your subscription from the Play Store.');
      return;
    }
    if (!connected) {
      showAlert('Purchases unavailable', 'Google Play billing is not available on this device. Install Limitter from Google Play to upgrade.');
      return;
    }

    setIsProcessing(true);
    const purchase = { product: 'plan', plan: newPlan, cycle: selectedCycle };
    logAnalyticsEvent('purchase_started', purchase);
    try {
      await buyPlan(newPlan, selectedCycle);
      const cycleLabel = selectedCycle === 'yearly' ? 'yearly' : 'monthly';
      showAlert('Plan activated', `You are now on the ${selectedPlan.name} ${cycleLabel} plan.`, [
        {
          text: 'Go to dashboard',
          onPress: () => navigation.navigate('DashboardScreen', { planUpdatedAt: Date.now() }),
        },
      ]);
    } catch (error: any) {
      const closed = USER_CANCEL_CODES.has(error?.code);
      logAnalyticsEvent('purchase_not_completed', { ...purchase, reason: closed ? 'closed' : 'error' });
      if (closed) return;
      showAlert('Error', error?.message || 'Failed to upgrade plan.');
    } finally {
      setIsProcessing(false);
    }
  };

  const footerPrice = splitPrice(priceLabelFor(selectedPlan, selectedCycle));

  return (
    <SafeAreaView style={s.container} edges={['left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <BackButton />
        <Text style={s.pageTitle}>Choose your plan</Text>
      </View>

      <ScrollView contentContainerStyle={[s.scrollContent, { paddingBottom: 112 + insets.bottom }]} showsVerticalScrollIndicator={false}>
        {subscriptionPlans.map(plan => {
          const isSelected = selectedPlanId === plan.id;
          const isCurrent = normalizePlan(plan.name) === currentUserPlan;
          const cycle = cycleByPlan[plan.id] || 'monthly';
          const price = splitPrice(priceLabelFor(plan, cycle));
          const metaLabel = [isCurrent ? 'Current' : null, plan.badge].filter(Boolean).join(' · ');

          return (
            <TouchableOpacity
              key={plan.id}
              activeOpacity={0.85}
              onPress={() => setSelectedPlanId(plan.id)}
              style={[s.planCard, isSelected && s.planCardSelected]}
            >
              <View style={s.planHeader}>
                <View style={[s.radioOuter, isSelected && s.radioOuterSelected]}>
                  {isSelected && <View style={s.radioInner} />}
                </View>
                <Text style={s.planName}>{plan.name}</Text>
                {metaLabel ? <Text style={s.planMeta}>{metaLabel}</Text> : null}
              </View>

              <View style={s.priceRow}>
                <Text style={s.priceAmount}>{price.amount}</Text>
                {price.period ? <Text style={s.pricePeriod}>{` ${price.period}`}</Text> : null}
              </View>

              {plan.supportsCycle && (
                <View style={s.cycleToggle}>
                  {(['monthly', 'yearly'] as BillingCycle[]).map(c => {
                    const active = cycle === c;
                    return (
                      <TouchableOpacity
                        key={c}
                        activeOpacity={0.85}
                        onPress={() =>
                          setCycleByPlan(prev => ({ ...prev, [plan.id]: c }))
                        }
                        style={[s.cycleOption, active && s.cycleOptionActive]}
                      >
                        <Text style={[s.cycleOptionText, active && s.cycleOptionTextActive]}>
                          {c === 'monthly' ? 'Monthly' : 'Yearly'}
                        </Text>
                        {c === 'yearly' && (
                          <Text style={[s.saveText, active && s.saveTextActive]}>
                            Save 10%
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <View style={s.featuresList}>
                {plan.features.map(f => (
                  <View key={f.text} style={s.featureRow}>
                    <View style={s.featureIcon}>
                      {f.enabled ? (
                        <Check size={16} color={colors.accent} strokeWidth={1.5} />
                      ) : (
                        <X size={16} color={colors.textMuted} strokeWidth={1.5} />
                      )}
                    </View>
                    <Text style={[s.featureText, !f.enabled && s.featureDisabled]}>
                      {f.text}
                    </Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          style={s.buyOverridesCard}
          onPress={() => navigation.navigate('BuyOverrides')}
          activeOpacity={0.7}
        >
          <Zap size={18} color={colors.textSecondary} strokeWidth={1.5} />
          <View style={s.buyOverridesContent}>
            <Text style={s.buyOverridesTitle}>Need overrides?</Text>
            <Text style={s.buyOverridesDesc}>Buy any number of overrides at $1.99 each</Text>
          </View>
          <ChevronRight size={16} color={colors.textMuted} strokeWidth={1.5} />
        </TouchableOpacity>

        <View style={s.trustRow}>
          <ShieldCheck size={16} color={colors.textMuted} strokeWidth={1.5} />
          <Text style={s.trustText}>Managed by Google Play</Text>
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>

      <View style={[s.footer, { paddingBottom: 16 + insets.bottom }]}>
        <View style={s.footerRow}>
          <View style={s.footerInfo}>
            <Text style={s.footerPlan}>
              {selectedPlan.name} Plan
              {selectedPlan.supportsCycle ? ` · ${selectedCycle === 'yearly' ? 'Yearly' : 'Monthly'}` : ''}
            </Text>
            <View style={s.footerPriceRow}>
              <Text style={s.footerPrice}>{footerPrice.amount}</Text>
              {footerPrice.period ? <Text style={s.footerPeriod}>{` ${footerPrice.period}`}</Text> : null}
            </View>
          </View>
          <TouchableOpacity
            style={[
              s.footerBtn,
              isCurrentPlan && s.footerBtnCurrent,
              isProcessing && s.footerBtnProcessing,
            ]}
            onPress={handleConfirmPay}
            disabled={isProcessing || isCurrentPlan}
            activeOpacity={0.85}
          >
            {isProcessing ? (
              <ActivityIndicator color={colors.onAccent} size="small" />
            ) : (
              <Text style={[s.footerBtnText, isCurrentPlan && s.footerBtnTextCurrent]}>
                {isCurrentPlan ? 'Current plan' : 'Upgrade now'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <SideDrawer visible={drawerOpen} active="settings" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16, minHeight: 44 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  scrollContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 120 },

  planCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20, marginBottom: 12, borderWidth: 1, borderColor: colors.hairline },
  planCardSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  planHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: colors.hairlineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  radioOuterSelected: { borderColor: colors.accent },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  planName: { flex: 1, fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  planMeta: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },

  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 12 },
  priceAmount: { fontFamily: font.monoMedium, fontSize: 28, lineHeight: 34, color: colors.text, ...tabular },
  pricePeriod: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },

  cycleToggle: { flexDirection: 'row', backgroundColor: colors.raised, borderRadius: radius.md, padding: 4, marginTop: 16, gap: 4 },
  cycleOption: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: radius.md - 4, gap: 6, borderWidth: 1, borderColor: 'transparent' },
  cycleOptionActive: { backgroundColor: colors.card, borderColor: colors.hairline },
  cycleOptionText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  cycleOptionTextActive: { color: colors.text },
  saveText: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  saveTextActive: { color: colors.accent },

  featuresList: { gap: 8, marginTop: 16 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: { width: 16, alignItems: 'center' },
  featureText: { flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  featureDisabled: { color: colors.textMuted },

  buyOverridesCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 14, borderWidth: 1, borderColor: colors.hairline, gap: 12, marginTop: 8, marginBottom: 16 },
  buyOverridesContent: { flex: 1 },
  buyOverridesTitle: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  buyOverridesDesc: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  trustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  trustText: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },

  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.card, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: 1, borderTopColor: colors.hairline },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16 },
  footerInfo: { flex: 1 },
  footerPlan: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  footerPriceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  footerPrice: { fontFamily: font.monoMedium, fontSize: 20, lineHeight: 26, color: colors.text, ...tabular },
  footerPeriod: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  footerBtn: { height: 48, minWidth: 140, paddingHorizontal: 20, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  footerBtnCurrent: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  footerBtnProcessing: { opacity: 0.7 },
  footerBtnText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
  footerBtnTextCurrent: { color: colors.textMuted },
});
