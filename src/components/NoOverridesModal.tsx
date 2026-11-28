import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { colors, font, radius } from '../theme';

interface Props {
    visible: boolean;
    appName?: string;
    onBuyOverride: () => void;
    onBuyPlan: () => void;
    onCancel: () => void;
}

export default function NoOverridesModal({
    visible,
    appName,
    onBuyOverride,
    onBuyPlan,
    onCancel,
}: Props) {
    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
            <View style={s.overlay}>
                <View style={s.card}>
                    <Text style={s.title}>No overrides left</Text>
                    <Text style={s.body}>
                        {appName || 'This app'} reached its daily limit. Buy an override or buy a plan to continue.
                    </Text>

                    <TouchableOpacity style={s.btnPrimary} onPress={onBuyOverride} activeOpacity={0.85}>
                        <Text style={s.btnPrimaryText}>Buy override</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={s.btnSecondary} onPress={onBuyPlan} activeOpacity={0.85}>
                        <Text style={s.btnSecondaryText}>Buy plan</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={s.btnGhost} onPress={onCancel} activeOpacity={0.7}>
                        <Text style={s.btnGhostText}>Cancel</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const s = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', paddingHorizontal: 24 },
    card: {
        backgroundColor: colors.card,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.hairline,
        padding: 20,
    },
    title: { fontSize: 17, lineHeight: 24, fontFamily: font.semibold, color: colors.text },
    body: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary, marginTop: 8, marginBottom: 20 },
    btnPrimary: { width: '100%', height: 44, backgroundColor: colors.accent, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    btnPrimaryText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15 },
    btnSecondary: { width: '100%', height: 44, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    btnSecondaryText: { color: colors.text, fontFamily: font.medium, fontSize: 15 },
    btnGhost: { width: '100%', height: 44, alignItems: 'center', justifyContent: 'center' },
    btnGhostText: { color: colors.textSecondary, fontFamily: font.medium, fontSize: 15 },
});
