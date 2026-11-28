import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { X } from 'lucide-react-native';
import { colors, font, radius } from '../../src/theme';

export interface BaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  headerLabel?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'; 
  blurBackground?: boolean;
  showCloseButton?: boolean;
  children: React.ReactNode;
}

export const BaseModal: React.FC<BaseModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  headerLabel,
  showCloseButton = true,
  children,
}) => {
  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={() => {}}>
            <View style={styles.modalContainer}>
              {/* Header */}
              {(title || subtitle || headerLabel || showCloseButton) && (
                <View style={styles.header}>
                  <View style={styles.headerTop}><View style={styles.titleContainer}>{headerLabel && <Text style={styles.headerLabel}>{headerLabel}</Text>}{title && (typeof title === 'string' || Array.isArray(title)) ? (<Text style={styles.title}>{title}</Text>) : (title)}</View>{showCloseButton && (<TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}><X size={18} color={colors.textSecondary} strokeWidth={1.5} /></TouchableOpacity>)}</View>
                  {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
                </View>
              )}

              {/* Body */}
              <View style={styles.body}>
                {children}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
  },
  header: {
    padding: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  titleContainer: {
    flex: 1,
  },
  headerLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: font.regular,
    color: colors.textMuted,
    marginBottom: 4,
  },
  title: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: font.semibold,
    color: colors.text,
  },
  closeBtn: {
    width: 44,
    height: 44,
    marginTop: -10,
    marginRight: -12,
    marginLeft: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    marginTop: 4,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: font.regular,
    color: colors.textSecondary,
  },
  body: {
    padding: 20,
    maxHeight: 500,
  },
});
