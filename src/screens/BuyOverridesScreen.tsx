import React, { useMemo, useState } from "react";
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    StatusBar,
    TextInput,
    ScrollView,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ChevronLeft, Minus, Plus } from 'lucide-react-native';
import { useBilling } from '../hooks/useBilling';
import { logAnalyticsEvent } from '../services/analyticsService';
import { showAlert } from '../components/AppAlert';
import { colors, font, radius, tabular } from '../theme';

const PRICE_PER_OVERRIDE = 1.99;
const MIN_OVERRIDES = 1;
const MAX_OVERRIDES = 999;

const USER_CANCEL_CODES = new Set(['E_USER_CANCELLED', 'E_USER_CANCELED']);

export default function BuyOverridesScreen() {
    const insets = useSafeAreaInsets();
    const navigation = useNavigation<any>();
    const { buyOverrides, connected } = useBilling();
    const [countText, setCountText] = useState('1');
    const [isProcessing, setIsProcessing] = useState(false);

    const count = useMemo(() => {
        const parsed = parseInt(countText, 10);
        if (isNaN(parsed) || parsed < 0) return 0;
        return parsed;
    }, [countText]);

    const totalPrice = useMemo(() => {
        return (count * PRICE_PER_OVERRIDE).toFixed(2);
    }, [count]);

    const isValid = count >= MIN_OVERRIDES && count <= MAX_OVERRIDES;

    const handleTextChange = (text: string) => {
        const cleaned = text.replace(/[^0-9]/g, '');
        setCountText(cleaned);
    };

    const increment = () => {
        const newValue = Math.min(MAX_OVERRIDES, count + 1);
        setCountText(String(newValue));
    };

    const decrement = () => {
        const newValue = Math.max(MIN_OVERRIDES, count - 1);
        setCountText(String(newValue));
    };

    const handleBuy = async () => {
        if (!isValid) {
            showAlert('Invalid amount', `Please enter a number between ${MIN_OVERRIDES} and ${MAX_OVERRIDES}.`);
            return;
        }
        if (!connected) {
            showAlert('Purchases unavailable', 'Google Play billing is not available on this device. Install Limitter from Google Play to upgrade.');
            return;
        }

        setIsProcessing(true);
        const purchase = { product: 'override', quantity: count };
        logAnalyticsEvent('purchase_started', purchase);
        try {
            const result = await buyOverrides(count);
            const credits = result?.appliedCredits ?? count;
            showAlert(
                'Overrides added',
                `${credits} override credit${credits === 1 ? '' : 's'} purchased.`,
                [{
                    text: 'OK',
                    onPress: () => navigation.navigate('DashboardScreen', { refreshAt: Date.now() }),
                }],
            );
        } catch (error: any) {
            const closed = USER_CANCEL_CODES.has(error?.code);
            logAnalyticsEvent('purchase_not_completed', { ...purchase, reason: closed ? 'closed' : 'error' });
            if (closed) return;
            showAlert('Error', error?.message || 'Failed to purchase overrides.');
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
            <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

            <View style={[s.header, { paddingTop: insets.top + 12 }]}>
                <TouchableOpacity
                    style={s.backBtn}
                    onPress={() => navigation.goBack()}
                    activeOpacity={0.7}
                    accessibilityLabel="Back"
                >
                    <ChevronLeft size={18} color={colors.text} strokeWidth={1.5} />
                </TouchableOpacity>
                <Text style={s.pageTitle}>Buy overrides</Text>
            </View>

            <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={s.infoText}>
                    Each override lets you unlock a blocked app or website once. Choose how many you want.
                </Text>

                <Text style={s.label}>Number of overrides</Text>
                <View style={s.counterRow}>
                    <TouchableOpacity
                        style={[s.stepBtn, count <= MIN_OVERRIDES && s.stepBtnDisabled]}
                        onPress={decrement}
                        disabled={count <= MIN_OVERRIDES || isProcessing}
                        activeOpacity={0.7}
                        accessibilityLabel="Decrease"
                    >
                        <Minus size={18} color={count <= MIN_OVERRIDES ? colors.textMuted : colors.text} strokeWidth={1.5} />
                    </TouchableOpacity>

                    <TextInput
                        style={s.input}
                        value={countText}
                        onChangeText={handleTextChange}
                        keyboardType="number-pad"
                        maxLength={3}
                        textAlign="center"
                        selectTextOnFocus
                        editable={!isProcessing}
                    />

                    <TouchableOpacity
                        style={[s.stepBtn, count >= MAX_OVERRIDES && s.stepBtnDisabled]}
                        onPress={increment}
                        disabled={count >= MAX_OVERRIDES || isProcessing}
                        activeOpacity={0.7}
                        accessibilityLabel="Increase"
                    >
                        <Plus size={18} color={count >= MAX_OVERRIDES ? colors.textMuted : colors.text} strokeWidth={1.5} />
                    </TouchableOpacity>
                </View>

                <View style={s.priceCard}>
                    <View style={[s.priceRow, s.priceRowBorder]}>
                        <Text style={s.priceLabel}>Price per override</Text>
                        <Text style={s.priceValue}>${PRICE_PER_OVERRIDE.toFixed(2)}</Text>
                    </View>
                    <View style={[s.priceRow, s.priceRowBorder]}>
                        <Text style={s.priceLabel}>Quantity</Text>
                        <Text style={s.priceValue}>× {count}</Text>
                    </View>
                    <View style={s.totalRow}>
                        <Text style={s.totalLabel}>Total</Text>
                        <Text style={s.totalValue}>${totalPrice}</Text>
                    </View>
                </View>

                <TouchableOpacity
                    style={[s.buyBtn, (!isValid || isProcessing) && s.buyBtnDisabled]}
                    onPress={handleBuy}
                    disabled={!isValid || isProcessing}
                    activeOpacity={0.85}
                >
                    {isProcessing ? (
                        <ActivityIndicator color={colors.onAccent} size="small" />
                    ) : (
                        <Text style={s.buyBtnText}>
                            {isValid ? `Proceed to payment • $${totalPrice}` : 'Enter a valid quantity'}
                        </Text>
                    )}
                </TouchableOpacity>

                <Text style={s.footnote}>
                    Payment is processed securely through Google Play.
                </Text>
            </ScrollView>
        </SafeAreaView>
    );
}

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingBottom: 16, minHeight: 44 },
    backBtn: { width: 36, height: 36, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
    pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
    content: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
    infoText: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginBottom: 32 },
    label: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginBottom: 12 },
    counterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 32 },
    stepBtn: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.hairlineStrong, alignItems: 'center', justifyContent: 'center' },
    stepBtnDisabled: { backgroundColor: colors.raised, borderColor: colors.hairline },
    input: { flex: 1, height: 48, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.hairlineStrong, fontSize: 24, lineHeight: 30, fontFamily: font.monoMedium, color: colors.text, paddingVertical: 0, ...tabular },
    priceCard: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.hairline, marginBottom: 20 },
    priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
    priceRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
    priceLabel: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    priceValue: { fontFamily: font.monoMedium, fontSize: 14, lineHeight: 20, color: colors.text, ...tabular },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingVertical: 16 },
    totalLabel: { fontFamily: font.medium, fontSize: 15, lineHeight: 22, color: colors.text },
    totalValue: { fontFamily: font.monoMedium, fontSize: 28, lineHeight: 34, color: colors.text, ...tabular },
    buyBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    buyBtnDisabled: { opacity: 0.4 },
    buyBtnText: { fontFamily: font.monoMedium, fontSize: 15, color: colors.onAccent, ...tabular },
    footnote: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted, textAlign: 'center', marginTop: 16 },
});
