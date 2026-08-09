import React, { useState, useContext, useMemo, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { BottomSheetModal, BottomSheetView, BottomSheetBackdrop, BottomSheetTextInput, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { ArrowLeft, ChevronRight, User } from 'lucide-react-native';
import Animated, { FadeIn, FadeOut, SlideInRight } from 'react-native-reanimated';
import { ThemeContext } from '../ThemeContext'; // Updated Import
import { apiManageSettlement, apiSendPushNotification } from '../services/api';

interface Debt {
  userId: string;
  name: string;
  amount: number;
}

interface SettleUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  sheetRef: React.RefObject<BottomSheetModal>;
  debts: Debt[];
  groupId?: string;
  onSuccess: () => void;
}

export default function SettleUpModal({ isOpen, onClose, sheetRef, debts, groupId, onSuccess }: SettleUpModalProps) {
  const { isDark, currency, currencySymbol, formatAmount } = useContext(ThemeContext);
  
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedDebt, setSelectedDebt] = useState<Debt | null>(null);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (debts.length === 1) {
        setSelectedDebt(debts[0]);
        setStep(2);
      } else {
        setStep(1);
        setSelectedDebt(null);
      }
      setAmount('');
    }
  }, [isOpen, debts]);

  const snapPoints = useMemo(() => ['80%', '90%'], []);

  const themeStyles = {
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    bottomSheet: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' },
    handleIndicator: { backgroundColor: isDark ? '#334155' : '#CBD5E1' },
    input: { backgroundColor: isDark ? '#0F172A' : '#F1F5F9', color: isDark ? '#F8FAFC' : '#0F172A' },
    card: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBg: { backgroundColor: isDark ? '#334155' : '#E2E8F0' }
  };

  const handleSettle = async () => {
    const val = parseFloat(amount);
    if (!val || val <= 0) return Alert.alert("Invalid Amount", "Please enter a valid settlement amount.");
    if (!selectedDebt) return Alert.alert("Selection Required", "Please select someone to pay.");

    setLoading(true);
    const { data, error } = await apiManageSettlement({
      action: 'initiate',
      receiver_id: selectedDebt.userId,
      group_id: groupId,
      amount: val,
      currency: currency 
    });
    setLoading(false);

    if (error || !data?.success) {
      Alert.alert("Error", error?.message || data?.error || "Failed to initiate settlement.");
    } else {
      Alert.alert("Success", `Settlement request sent to ${selectedDebt.name}.`);
      
      // Safely call the notification function to prevent crashes
      if (typeof apiSendPushNotification === 'function') {
        apiSendPushNotification({
          type: 'settlement_request',
          target_id: selectedDebt.userId,
          amount: val,
          currency: currency
        });
      } else {
        console.warn("apiSendPushNotification is not configured properly in services/api.ts");
      }

      setAmount('');
      onClose();
      sheetRef.current?.dismiss();
      onSuccess();
    }
  };

  const renderBackdrop = useCallback((props: any) => <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />, []);

  return (
    <BottomSheetModal ref={sheetRef} index={0} snapPoints={snapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} onDismiss={onClose} keyboardBehavior="extend">
      <BottomSheetView style={styles.container}>
        
        {step === 1 && (
          <Animated.View entering={FadeIn.duration(300)} exiting={FadeOut.duration(200)} style={styles.stepContainer}>
            <Text style={[styles.title, themeStyles.textPrimary]} allowFontScaling={false}>Select who to pay</Text>
            <BottomSheetScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
              {debts.map(d => (
                <TouchableOpacity key={d.userId} style={[styles.debtRow, themeStyles.card]} onPress={() => { setSelectedDebt(d); setStep(2); }}>
                  <View style={[styles.avatar, themeStyles.iconBg]}>
                    <User size={20} color={isDark ? '#F8FAFC' : '#64748B'} />
                  </View>
                  <View style={styles.debtInfo}>
                    <Text style={[styles.debtName, themeStyles.textPrimary]} allowFontScaling={false}>{d.name}</Text>
                    <Text style={[styles.debtAmount, themeStyles.textSecondary]} allowFontScaling={false}>You owe {currencySymbol}{formatAmount(d.amount)}</Text>
                  </View>
                  <ChevronRight size={20} color="#94A3B8" />
                </TouchableOpacity>
              ))}
            </BottomSheetScrollView>
          </Animated.View>
        )}

        {step === 2 && selectedDebt && (
          <Animated.View entering={SlideInRight.duration(300)} exiting={FadeOut.duration(200)} style={styles.stepContainer}>
            <View style={styles.step2Header}>
              {debts.length > 1 ? (
                <TouchableOpacity onPress={() => setStep(1)} style={styles.backBtn}>
                  <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
                </TouchableOpacity>
              ) : <View style={{ width: 32 }} />}
              <Text style={[styles.title, themeStyles.textPrimary, { marginBottom: 0 }]} allowFontScaling={false}>Pay {selectedDebt.name}</Text>
              <View style={{ width: 32 }} />
            </View>
            
            <View style={styles.inputSection}>
              <View style={styles.amountWrapper}>
                <Text style={[styles.currency, themeStyles.textSecondary]} allowFontScaling={false}>{currencySymbol}</Text>
                <BottomSheetTextInput
                  style={[styles.input, themeStyles.input]}
                  keyboardType="decimal-pad"
                  value={amount}
                  onChangeText={setAmount}
                  placeholder="0.00"
                  placeholderTextColor="#64748B"
                  autoFocus
                />
              </View>

              <TouchableOpacity style={styles.allBtn} onPress={() => setAmount(String(selectedDebt.amount))}>
                <Text style={styles.allBtnTxt} allowFontScaling={false}>All ({currencySymbol}{formatAmount(selectedDebt.amount)})</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.submitBtn} onPress={handleSettle} disabled={loading}>
                {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.submitTxt} allowFontScaling={false}>Send Request</Text>}
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

      </BottomSheetView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 24 },
  stepContainer: { flex: 1, width: '100%' },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 20, textAlign: 'center' },
  listContent: { paddingBottom: 20 },
  debtRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  debtInfo: { flex: 1 },
  debtName: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  debtAmount: { fontSize: 14, fontWeight: '500' },
  step2Header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 32 },
  backBtn: { padding: 4, marginLeft: -4 },
  inputSection: { alignItems: 'center', marginTop: 16 },
  amountWrapper: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  currency: { fontSize: 36, fontWeight: '700', marginRight: 12 },
  input: { fontSize: 48, fontWeight: '800', width: 200, textAlign: 'center', borderRadius: 16, paddingVertical: 12 },
  allBtn: { backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 16, marginBottom: 32 },
  allBtnTxt: { color: '#10B981', fontWeight: '700', fontSize: 16 },
  submitBtn: { backgroundColor: '#10B981', width: '100%', paddingVertical: 16, borderRadius: 16, alignItems: 'center' },
  submitTxt: { color: '#FFF', fontSize: 16, fontWeight: '700' }
});