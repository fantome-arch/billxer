import React, { useState, useEffect, useContext, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetBalances } from '../services/api';

export default function GroupBalancesScreen() {
  const { isDark, currency, currencySymbol, formatAmount } = useContext(ThemeContext);
  const navigation = useNavigation();
  const route = useRoute<any>();
  const { groupId, groupName } = route.params;

  const [loading, setLoading] = useState(true);
  const [balances, setBalances] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
  };

  const fetchBalances = async () => {
    try {
      setLoading(true);
      const res = await apiGetBalances({ group_id: groupId, target_currency: currency });
      if (res.data) {
        setBalances(res.data.balances || []);
        setSettlements(res.data.suggested_settlements || []);
      }
    } catch (err) {
      console.error("Error fetching balances:", err);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchBalances(); }, [groupId, currency]));

  if (loading) {
    return (
      <View style={[styles.centerContainer, themeStyles.container]}>
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, themeStyles.iconBackground]}>
          <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} numberOfLines={1}>{groupName} Balances</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {settlements.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, themeStyles.textSecondary]} allowFontScaling={false}>Suggested Settlements</Text>
            {settlements.map((s, idx) => (
              <View key={idx} style={[styles.rowCard, themeStyles.cardBackground]}>
                <View style={styles.rowTextContainer}>
                  <Text style={[styles.rowText, themeStyles.textPrimary]}>
                    <Text style={{ fontWeight: '700' }}>{s.from_name}</Text> owes <Text style={{ fontWeight: '700' }}>{s.to_name}</Text>
                  </Text>
                </View>
                <Text style={styles.rowAmount}>{currencySymbol}{formatAmount(s.amount)}</Text>
              </View>
            ))}
          </>
        )}

        <Text style={[styles.sectionTitle, themeStyles.textSecondary, { marginTop: settlements.length > 0 ? 32 : 0 }]} allowFontScaling={false}>Individual Net Balances</Text>
        {balances.map((b) => (
          <View key={b.user_id} style={[styles.rowCard, themeStyles.cardBackground]}>
            <View style={styles.rowTextContainer}>
              <Text style={[styles.rowText, themeStyles.textPrimary, { fontWeight: '600' }]}>{b.name}</Text>
            </View>
            <Text style={[styles.rowAmount, { color: b.net_balance < 0 ? '#EF4444' : b.net_balance > 0 ? '#10B981' : themeStyles.textSecondary.color }]}>
              {b.net_balance < 0 ? '-' : b.net_balance > 0 ? '+' : ''}{currencySymbol}{formatAmount(b.net_balance)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center', paddingHorizontal: 16 },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 40 },
  sectionTitle: { fontSize: 14, fontWeight: '600', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  rowCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  rowTextContainer: { flex: 1, paddingRight: 12 },
  rowText: { fontSize: 16 },
  rowAmount: { fontSize: 16, fontWeight: '700', color: '#10B981' },
});