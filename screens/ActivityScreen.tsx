import React, { useState, useCallback, useContext } from 'react';
import { View, Text, StyleSheet, Platform, ActivityIndicator, FlatList, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Receipt, CheckCircle2, Trash2, Info, Edit2 } from 'lucide-react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetActivities } from '../services/api';

export default function ActivityScreen() {
  const { isDark, currencySymbol, convertAmount, formatAmount } = useContext(ThemeContext);

  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  
  const LIMIT = 20;

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
  };

  const fetchActivities = async (isRefresh = false) => {
    try {
      if (!isRefresh) setLoading(true);
      const { data } = await apiGetActivities({ limit: LIMIT, offset: 0 });
      if (data?.success) {
        setActivities(data.activities || []);
        setHasMore((data.activities || []).length === LIMIT);
        setOffset(0);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchActivities(); }, []));

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const nextOffset = offset + LIMIT;
    
    try {
      const { data } = await apiGetActivities({ limit: LIMIT, offset: nextOffset });
      if (data?.success) {
        const fetched = data.activities || [];
        setHasMore(fetched.length === LIMIT);
        setActivities(prev => [...prev, ...fetched]);
        setOffset(nextOffset);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const renderItem = ({ item }: { item: any }) => {
    const isSettlement = item.action_type === 'settlement_confirmed';
    const isDelete = item.action_type === 'expense_deleted';
    const isAdd = item.action_type === 'expense_added';
    const isUpdate = item.action_type === 'expense_updated';

    let bgColor = '#E0E7FF';
    let icon = <Info size={20} color="#4F46E5" />;
    let amountColor = themeStyles.textSecondary.color;

    if (isSettlement) {
      bgColor = '#D1FAE5'; icon = <CheckCircle2 size={20} color="#059669" />; amountColor = '#059669';
    } else if (isDelete) {
      bgColor = '#FEE2E2'; icon = <Trash2 size={20} color="#DC2626" />;
    } else if (isAdd) {
      bgColor = '#ECFDF5'; icon = <Receipt size={20} color="#10B981" />; amountColor = '#10B981';
    } else if (isUpdate) {
      bgColor = '#FEF3C7'; icon = <Edit2 size={20} color="#D97706" />; amountColor = '#D97706';
    }

    return (
      <View style={[styles.activityCard, themeStyles.cardBackground]}>
        <View style={[styles.iconContainer, { backgroundColor: bgColor }]}>
          {icon}
        </View>
        
        <View style={styles.activityInfo}>
          <Text style={[styles.activityDescription, themeStyles.textPrimary]} numberOfLines={2} adjustsFontSizeToFit>{item.description}</Text>
          <Text style={[styles.activityDate, themeStyles.textSecondary]} allowFontScaling={false}>
            {new Date(item.created_at).toLocaleDateString()} • {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
        
        {item.amount && (
          <View style={styles.amountContainer}>
            <Text style={[styles.activityAmount, { color: amountColor }]} allowFontScaling={false}>
              {currencySymbol}{formatAmount(convertAmount(Number(item.amount), item.currency))}
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <Animated.View entering={FadeInDown.duration(600)} style={styles.header}>
        <Text style={[styles.title, themeStyles.textPrimary]} allowFontScaling={false}>Activity</Text>
      </Animated.View>

      {loading && !refreshing ? (
        <View style={styles.centerContainer}><ActivityIndicator size="large" color="#10B981" /></View>
      ) : (
        <Animated.View entering={FadeInDown.duration(600).delay(150)} style={{ flex: 1 }}>
          <FlatList
            data={activities}
            keyExtractor={item => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.5}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchActivities(true)} tintColor="#10B981" />}
            ListEmptyComponent={
              <View style={styles.emptyStateContainer}>
                <View style={[styles.emptyIconCircle, themeStyles.iconBackground]}><Receipt size={32} color="#10B981" /></View>
                <Text style={[styles.emptyStateTitle, themeStyles.textPrimary]} allowFontScaling={false}>No recent activity</Text>
                <Text style={[styles.emptyStateText, themeStyles.textSecondary]} allowFontScaling={false}>
                  Expenses you add or settlements you make will appear here.
                </Text>
              </View>
            }
            ListFooterComponent={loadingMore ? <ActivityIndicator style={{ paddingVertical: 20 }} color="#10B981" /> : null}
          />
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 100, width: '100%', maxWidth: 600, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingBottom: 24, paddingTop: Platform.OS === 'ios' ? 10 : 40 },
  title: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  emptyStateContainer: { paddingVertical: 48, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  emptyIconCircle: { width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  emptyStateTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptyStateText: { fontSize: 15, fontWeight: '500', textAlign: 'center', lineHeight: 22 },
  activityCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  iconContainer: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  activityInfo: { flex: 1, paddingRight: 12 },
  activityDescription: { fontSize: 15, fontWeight: '600', marginBottom: 4 },
  activityDate: { fontSize: 12, fontWeight: '500' },
  amountContainer: { alignItems: 'flex-end' },
  activityAmount: { fontSize: 16, fontWeight: '700' },
});