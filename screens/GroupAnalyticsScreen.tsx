import React, { useState, useEffect, useContext, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, TrendingUp, DollarSign, PieChart as PieIcon, BarChart3 } from 'lucide-react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetGroupDetails, apiGetExpenses } from '../services/api';
import InfiniteSpendingChart from '../components/InfiniteSpendingChart';

export default function GroupAnalyticsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { groupId, groupName } = route.params;
  const { isDark, currencySymbol, formatAmount, convertAmount } = useContext(ThemeContext);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  
  const [expenses, setExpenses] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 30;

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    card: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBg: { backgroundColor: isDark ? '#334155' : '#F1F5F9' }
  };

  const fetchAnalyticsData = async () => {
    setLoading(true);
    try {
      const [groupRes, expensesRes] = await Promise.all([
        apiGetGroupDetails(groupId),
        apiGetExpenses({ group_id: groupId, limit: LIMIT, offset: 0 })
      ]);

      if (groupRes.data && groupRes.data.success) {
        setMembers((groupRes.data.members || []).map((m: any) => ({
          id: m.user_id,
          name: m.profiles?.name || 'Unknown'
        })));
      }

      if (expensesRes.data && expensesRes.data.success) {
        const initialExpenses = expensesRes.data.expenses || [];
        setExpenses(initialExpenses);
        setOffset(0);
        setHasMore(initialExpenses.length === LIMIT);
      }
    } catch (err) {
      console.error("[Analytics] Error loading datasets:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadMoreData = async () => {
    if (loadingMoreHistory || !hasMore) return;
    setLoadingMoreHistory(true);

    const nextOffset = offset + LIMIT;
    try {
      const { data } = await apiGetExpenses({ group_id: groupId, limit: LIMIT, offset: nextOffset });
      
      if (data && data.success) {
        const newExpenses = data.expenses || [];
        setExpenses(prev => [...prev, ...newExpenses]);
        setOffset(nextOffset);
        setHasMore(newExpenses.length === LIMIT);
      }
    } catch (err) {
      console.error("[Analytics] Error paginating:", err);
    } finally {
      setLoadingMoreHistory(false);
    }
  };

  useEffect(() => {
    fetchAnalyticsData();
  }, [groupId]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchAnalyticsData();
  };

  // --- ANALYTICS CALCULATIONS ---
  
  const timelineData = useMemo(() => {
    return expenses.map(e => ({
      timestamp: new Date(e.created_at).getTime(),
      value: convertAmount(Number(e.total_amount), e.currency)
    }));
  }, [expenses]);

  const memberContributions = useMemo(() => {
    const tracking: Record<string, number> = {};
    members.forEach(m => (tracking[m.id] = 0));
    
    let overallPaid = 0;
    expenses.forEach(e => {
      e.payers?.forEach((p: any) => {
        if (tracking[p.user_id] !== undefined) {
          const convertedAmount = convertAmount(Number(p.amount_paid), e.currency);
          tracking[p.user_id] += convertedAmount;
          overallPaid += convertedAmount;
        }
      });
    });

    return members.map(m => ({
      name: m.name,
      totalPaid: tracking[m.id],
      percentage: overallPaid > 0 ? (tracking[m.id] / overallPaid) * 100 : 0
    })).sort((a, b) => b.totalPaid - a.totalPaid);
  }, [expenses, members]);

  const categorySpending = useMemo(() => {
    const tracking: Record<string, number> = {};
    let totalSpent = 0;

    expenses.forEach(e => {
      const convertedAmount = convertAmount(Number(e.total_amount), e.currency);
      tracking[e.category] = (tracking[e.category] || 0) + convertedAmount;
      totalSpent += convertedAmount;
    });

    return Object.keys(tracking).map(cat => ({
      category: cat,
      amount: tracking[cat],
      percentage: totalSpent > 0 ? (tracking[cat] / totalSpent) * 100 : 0
    })).sort((a, b) => b.amount - a.amount);
  }, [expenses]);

  const aggregateMetrics = useMemo(() => {
    const gross = expenses.reduce((acc, e) => acc + convertAmount(Number(e.total_amount), e.currency), 0);
    const avg = expenses.length > 0 ? gross / expenses.length : 0;
    return { gross, avg };
  }, [expenses]);

  const allocationColors = ['#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EC4899', '#14B8A6'];

  if (loading && !refreshing) {
    return (
      <View style={[styles.center, themeStyles.container]}>
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, themeStyles.iconBg]}>
          <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} numberOfLines={1}>{groupName} Analytics</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView 
        contentContainerStyle={styles.scrollContent} 
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#10B981" />}
      >
        <View style={styles.metricsRow}>
          <View style={[styles.metricCard, themeStyles.card]}>
            <View style={[styles.iconContainer, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}><DollarSign size={20} color="#10B981" /></View>
            <Text style={[styles.metricLabel, themeStyles.textSecondary]} allowFontScaling={false}>Total Volume</Text>
            <Text style={[styles.metricValue, themeStyles.textPrimary]} allowFontScaling={false}>{currencySymbol}{formatAmount(aggregateMetrics.gross)}</Text>
          </View>
          <View style={[styles.metricCard, themeStyles.card]}>
            <View style={[styles.iconContainer, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}><TrendingUp size={20} color="#3B82F6" /></View>
            <Text style={[styles.metricLabel, themeStyles.textSecondary]} allowFontScaling={false}>Average/Bill</Text>
            <Text style={[styles.metricValue, themeStyles.textPrimary]} allowFontScaling={false}>{currencySymbol}{formatAmount(aggregateMetrics.avg)}</Text>
          </View>
        </View>

        <View style={[styles.sectionCard, themeStyles.card, { paddingBottom: 8 }]}>
          <InfiniteSpendingChart 
            data={timelineData} 
            loadingMore={loadingMoreHistory} 
            currencySymbol={currencySymbol} 
            isDark={isDark}
            onLoadMore={loadMoreData}
          />
        </View>

        <View style={[styles.sectionCard, themeStyles.card]}>
          <View style={styles.sectionHeaderRow}>
            <PieIcon size={20} color="#8B5CF6" style={{ marginRight: 8 }} />
            <Text style={[styles.sectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Member Contributions</Text>
          </View>
          
          {memberContributions.map((member, index) => {
            const currentColor = allocationColors[index % allocationColors.length];
            return (
              <View key={member.name} style={styles.breakdownRow}>
                <View style={styles.breakdownLabelRow}>
                  <View style={[styles.colorDot, { backgroundColor: currentColor }]} />
                  <Text style={[styles.itemName, themeStyles.textPrimary]} numberOfLines={1}>{member.name}</Text>
                  <Text style={[styles.itemVal, themeStyles.textSecondary]} allowFontScaling={false}>
                    {currencySymbol}{formatAmount(member.totalPaid)}
                  </Text>
                </View>
                <View style={[styles.progressBarBg, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
                  <View style={[styles.progressBarFill, { width: `${member.percentage}%`, backgroundColor: currentColor }]} />
                </View>
                <Text style={[styles.percentageLabel, themeStyles.textSecondary]} allowFontScaling={false}>{member.percentage.toFixed(1)}%</Text>
              </View>
            );
          })}
        </View>

        <View style={[styles.sectionCard, themeStyles.card]}>
          <View style={styles.sectionHeaderRow}>
            <BarChart3 size={20} color="#F59E0B" style={{ marginRight: 8 }} />
            <Text style={[styles.sectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Spending by Category</Text>
          </View>

          {categorySpending.length === 0 ? (
            <Text style={[styles.emptyText, themeStyles.textSecondary]} allowFontScaling={false}>No item entries found for calculation patterns.</Text>
          ) : (
            categorySpending.map((cat, index) => {
              const currentColor = allocationColors[(index + 2) % allocationColors.length];
              return (
                <View key={cat.category} style={styles.breakdownRow}>
                  <View style={styles.breakdownLabelRow}>
                    <View style={[styles.colorDot, { backgroundColor: currentColor }]} />
                    <Text style={[styles.itemName, themeStyles.textPrimary]} numberOfLines={1}>{cat.category}</Text>
                    <Text style={[styles.itemVal, themeStyles.textSecondary]} allowFontScaling={false}>
                      {currencySymbol}{formatAmount(cat.amount)}
                    </Text>
                  </View>
                  <View style={[styles.progressBarBg, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
                    <View style={[styles.progressBarFill, { width: `${cat.percentage}%`, backgroundColor: currentColor }]} />
                  </View>
                  <Text style={[styles.percentageLabel, themeStyles.textSecondary]} allowFontScaling={false}>{cat.percentage.toFixed(1)}%</Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center', paddingHorizontal: 12 },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 40 },
  metricsRow: { flexDirection: 'row', gap: 12, marginBottom: 16, marginTop: 12 },
  metricCard: { flex: 1, padding: 16, borderRadius: 20, borderWidth: 1 },
  iconContainer: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  metricLabel: { fontSize: 13, fontWeight: '500', marginBottom: 4 },
  metricValue: { fontSize: 20, fontWeight: '800' },
  sectionCard: { padding: 20, borderRadius: 24, borderWidth: 1, marginBottom: 16 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  breakdownRow: { marginBottom: 16, width: '100%' },
  breakdownLabelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  colorDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  itemName: { fontSize: 15, fontWeight: '600', flex: 1, paddingRight: 8 },
  itemVal: { fontSize: 15, fontWeight: '700' },
  progressBarBg: { height: 8, borderRadius: 4, width: '100%', overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 4 },
  percentageLabel: { fontSize: 12, fontWeight: '500', textAlign: 'right', marginTop: 4 },
  emptyText: { fontStyle: 'italic', fontSize: 14, textAlign: 'center', marginVertical: 12 }
});