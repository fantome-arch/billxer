import React, { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { BottomSheetModal, BottomSheetView, BottomSheetScrollView, BottomSheetBackdrop } from '@gorhom/bottom-sheet';
import { Receipt, Utensils, Car, Home as HomeIcon, Film, Lightbulb, ShoppingCart, Sofa, MoreHorizontal } from 'lucide-react-native';
import { Skeleton } from 'moti/skeleton';
import { apiGetExpenseDetails } from '../services/api';
import { supabase } from '../supabase';
import { ThemeContext } from '../ThemeContext'; // Updated Import

const getCategoryIcon = (category: string, size = 20, color = "#10B981") => {
  switch(category) {
    case 'Food': return <Utensils size={size} color={color} />;
    case 'Transport': return <Car size={size} color={color} />;
    case 'Housing': return <HomeIcon size={size} color={color} />;
    case 'Entertainment': return <Film size={size} color={color} />;
    case 'Utilities': return <Lightbulb size={size} color={color} />;
    case 'Shopping': return <ShoppingCart size={size} color={color} />;
    case 'Bill': return <Receipt size={size} color={color} />;
    case 'Household': return <Sofa size={size} color={color} />;
    default: return <MoreHorizontal size={size} color={color} />;
  }
};

interface ExpenseDetailsModalProps {
  expenseId: string | null;
  isOpen: boolean;
  onClose: () => void;
  sheetRef: React.RefObject<BottomSheetModal>;
}

export default function ExpenseDetailsModal({ expenseId, isOpen, onClose, sheetRef }: ExpenseDetailsModalProps) {
  const { isDark, currencySymbol, convertAmount, formatAmount } = useContext(ThemeContext);
  const [loading, setLoading] = useState(false);
  const [expense, setExpense] = useState<any | null>(null);
  const [myId, setMyId] = useState<string | null>(null);

  const snapPoints = useMemo(() => ['70%', '92%'], []);

  const themeStyles = {
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
    bottomSheet: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' },
    handleIndicator: { backgroundColor: isDark ? '#334155' : '#CBD5E1' }
  };

  const skeletonColorMode = isDark ? 'dark' : 'light';

  useEffect(() => {
    const fetchUserAndDetails = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setMyId(user.id);

      if (isOpen && expenseId) {
        setLoading(true);
        try {
          const { data, error } = await apiGetExpenseDetails(expenseId);
          if (error || !data?.success) throw new Error(error?.message || data?.error || "Could not load details.");
          setExpense(data.expense);
        } catch (err) {
          console.error("Error loading expense details:", err);
        } finally {
          setLoading(false);
        }
      } else {
        setExpense(null);
      }
    };

    fetchUserAndDetails();
  }, [isOpen, expenseId]);

  const getUserPersonalExpenseSummary = () => {
    if (!expense || !myId) return null;

    const paidRecord = expense.payers?.find((p: any) => p.user_id === myId);
    const owedRecord = expense.splits?.find((s: any) => s.user_id === myId);

    const paid = paidRecord ? Number(paidRecord.amount_paid) : 0;
    const owed = owedRecord ? Number(owedRecord.amount_owed) : 0;
    const netConverted = convertAmount(paid - owed, expense.currency);

    if (Math.abs(netConverted) < 0.01) {
      return { text: "You are settled up on this expense", color: isDark ? '#94A3B8' : '#64748B' };
    } else if (netConverted > 0) {
      return { text: `You are owed ${currencySymbol}${formatAmount(netConverted)}`, color: '#10B981' }; 
    } else {
      return { text: `You owe ${currencySymbol}${formatAmount(netConverted)}`, color: '#EF4444' }; 
    }
  };

  const personalSummary = getUserPersonalExpenseSummary();

  const formatLocalTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return `${date.toLocaleDateString()} at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const renderBackdrop = useCallback((props: any) => (
    <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />
  ), []);

  return (
    <BottomSheetModal ref={sheetRef} index={0} snapPoints={snapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} onDismiss={onClose}>
      {loading || !expense ? (
        <BottomSheetScrollView contentContainerStyle={styles.detailsModalContent} showsVerticalScrollIndicator={false}>
          <View style={styles.detailsHeader}>
            <Skeleton colorMode={skeletonColorMode} width={64} height={64} radius={20} />
            <View style={{ height: 16 }} />
            <Skeleton colorMode={skeletonColorMode} width={200} height={24} radius={6} />
            <View style={{ height: 12 }} />
            <Skeleton colorMode={skeletonColorMode} width={120} height={36} radius={8} />
            <View style={{ height: 12 }} />
            <Skeleton colorMode={skeletonColorMode} width={150} height={14} radius={4} />
          </View>
          <View style={[styles.detailsSection, themeStyles.cardBackground]}>
            <Skeleton colorMode={skeletonColorMode} width={100} height={18} radius={4} />
            <View style={{ height: 12 }} />
            <Skeleton colorMode={skeletonColorMode} width={'100%'} height={16} radius={4} />
          </View>
        </BottomSheetScrollView>
      ) : (
        <BottomSheetScrollView contentContainerStyle={styles.detailsModalContent} showsVerticalScrollIndicator={false}>
          <View style={styles.detailsHeader}>
            <View style={[styles.detailsIconContainer, themeStyles.iconBackground]}>{getCategoryIcon(expense.category, 32)}</View>
            <Text style={[styles.detailsTitle, themeStyles.textPrimary]} allowFontScaling={false}>{expense.description}</Text>
            <Text style={styles.detailsAmount} allowFontScaling={false}>{currencySymbol}{formatAmount(convertAmount(expense.total_amount, expense.currency))}</Text>
            <Text style={[styles.detailsDate, themeStyles.textSecondary]} allowFontScaling={false}>Added {formatLocalTime(expense.created_at)}</Text>
            
            {personalSummary && (
              <View style={[styles.statusBadge, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9' }]}>
                <Text style={[styles.statusText, { color: personalSummary.color }]} allowFontScaling={false}>
                  {personalSummary.text}
                </Text>
              </View>
            )}
          </View>

          {expense.notes && (
            <View style={[styles.detailsSection, themeStyles.cardBackground]}>
              <Text style={[styles.detailsSectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Notes</Text>
              <Text style={[styles.detailsNotesText, themeStyles.textSecondary]}>{expense.notes}</Text>
            </View>
          )}

          {expense.receipt_url && (
            <View style={[styles.detailsSection, themeStyles.cardBackground]}>
              <Text style={[styles.detailsSectionTitle, themeStyles.textPrimary, { marginBottom: 12 }]} allowFontScaling={false}>Receipt</Text>
              <Image source={{ uri: expense.receipt_url }} style={styles.detailsReceiptImage} resizeMode="cover" />
            </View>
          )}

          <View style={[styles.detailsSection, themeStyles.cardBackground]}>
            <Text style={[styles.detailsSectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Paid by</Text>
            {expense.payers?.map((p: any) => (
              <View key={p.id || p.user_id} style={styles.detailsRow}>
                <Text style={[styles.detailsRowName, themeStyles.textSecondary]}>{p.name}</Text>
                <Text style={[styles.detailsRowAmount, themeStyles.textPrimary]}>{currencySymbol}{formatAmount(convertAmount(p.amount_paid, expense.currency))}</Text>
              </View>
            ))}
          </View>

          <View style={[styles.detailsSection, themeStyles.cardBackground]}>
            <Text style={[styles.detailsSectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Split between</Text>
            {expense.splits?.map((s: any) => (
              <View key={s.id || s.user_id} style={styles.detailsRow}>
                <Text style={[styles.detailsRowName, themeStyles.textSecondary]}>{s.name}</Text>
                <Text style={[styles.detailsRowAmount, themeStyles.textPrimary]}>{currencySymbol}{formatAmount(convertAmount(s.amount_owed, expense.currency))}</Text>
              </View>
            ))}
          </View>
        </BottomSheetScrollView>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  detailsModalContent: { paddingHorizontal: 24, paddingBottom: 40, paddingTop: 12 },
  detailsHeader: { alignItems: 'center', marginBottom: 32 },
  detailsIconContainer: { width: 64, height: 64, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  detailsTitle: { fontSize: 24, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  detailsAmount: { fontSize: 36, fontWeight: '800', color: '#10B981', marginBottom: 6 },
  detailsDate: { fontSize: 14, fontWeight: '500', marginBottom: 16 },
  statusBadge: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, marginTop: 4 },
  statusText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  detailsSection: { padding: 20, borderRadius: 16, borderWidth: 1, marginBottom: 16 },
  detailsSectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16 },
  detailsNotesText: { fontSize: 16, lineHeight: 24 },
  detailsReceiptImage: { width: '100%', height: 200, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  detailsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  detailsRowName: { fontSize: 16, fontWeight: '500' },
  detailsRowAmount: { fontSize: 16, fontWeight: '700' }
});