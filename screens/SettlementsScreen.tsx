import React, { useState, useEffect, useContext, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckCircle2, XCircle, Clock, ArrowLeft } from 'lucide-react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetSettlements, apiManageSettlement, apiSendPushNotification } from '../services/api';
import { supabase } from '../supabase';

type FilterType = 'all' | 'pending' | 'confirmed' | 'rejected';

export default function SettlementsScreen() {
  const { isDark, currencySymbol, convertAmount, formatAmount } = useContext(ThemeContext);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  
  const groupId = route.params?.groupId;
  const groupName = route.params?.groupName;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [myId, setMyId] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const LIMIT = 20;

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
  };

  const fetchSettlements = async (isRefreshing = false) => {
    try {
      if (!isRefreshing) setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setMyId(user.id);

      const payload = { 
        limit: LIMIT, 
        offset: 0, 
        status: activeFilter, 
        group_id: groupId 
      };

      const { data, error } = await apiGetSettlements(payload);
      if (error || !data?.success) throw new Error("Failed to load");

      setSettlements(data.settlements || []);
      setHasMore((data.settlements || []).length === LIMIT);
      setOffset(0);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchSettlements(); }, [activeFilter, groupId]));

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const nextOffset = offset + LIMIT;
    try {
      const { data } = await apiGetSettlements({ 
        limit: LIMIT, 
        offset: nextOffset, 
        status: activeFilter, 
        group_id: groupId 
      });
      if (data?.success) {
        const fetched = data.settlements || [];
        setHasMore(fetched.length === LIMIT);
        setSettlements(prev => [...prev, ...fetched]);
        setOffset(nextOffset);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleAction = async (id: string, action: 'confirm' | 'reject') => {
    setLoading(true);
    try {
      const { data, error } = await apiManageSettlement({ action, settlement_id: id });
      if (error || !data?.success) throw new Error(error?.message || data?.error);
      
      if (typeof apiSendPushNotification === 'function') {
        apiSendPushNotification({ 
          type: 'settlement_resolution', 
          status: action === 'confirm' ? 'confirmed' : 'rejected' 
        });
      }
    } catch (err: any) {
      Alert.alert("Error", err.message);
    }
    fetchSettlements();
  };

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        {groupId && (
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
          </TouchableOpacity>
        )}
        <Text style={[styles.title, themeStyles.textPrimary]} allowFontScaling={false}>
          {groupId ? `${groupName} Settlements` : 'Settlements'}
        </Text>
      </View>

      <View style={styles.filterRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, gap: 12 }}>
          {['all', 'pending', 'confirmed', 'rejected'].map((filter) => (
            <TouchableOpacity 
              key={filter} 
              style={[styles.filterChip, activeFilter === filter ? styles.filterActive : themeStyles.cardBackground]} 
              onPress={() => setActiveFilter(filter as FilterType)}
            >
              <Text style={[styles.filterTxt, activeFilter === filter ? styles.filterTxtActive : themeStyles.textPrimary]}>
                {filter.charAt(0).toUpperCase() + filter.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}><ActivityIndicator color="#10B981" size="large" /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchSettlements(true)} tintColor="#10B981" />}>
          {settlements.length === 0 ? (
            <View style={styles.emptyState}>
              <CheckCircle2 size={48} color="#94A3B8" />
              <Text style={[styles.emptyTxt, themeStyles.textSecondary]}>No settlements found.</Text>
            </View>
          ) : (
            <>
              {settlements.map((s) => {
                const isReceiver = s.receiver_id === myId;
                const otherName = isReceiver ? s.sender?.name : s.receiver?.name;
                
                return (
                  <View key={s.id} style={[styles.card, themeStyles.cardBackground]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[styles.desc, themeStyles.textPrimary]} numberOfLines={2}>
                          {isReceiver ? `${otherName} requested to settle` : `You sent a request to ${otherName}`}
                        </Text>
                        <Text style={styles.amount}>
                          {currencySymbol}{formatAmount(convertAmount(Number(s.amount), s.currency))}
                        </Text>
                        <Text style={[styles.dateTxt, themeStyles.textSecondary]}>{new Date(s.created_at).toLocaleDateString()}</Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: s.status === 'pending' ? '#FEF3C7' : s.status === 'confirmed' ? '#D1FAE5' : '#FEE2E2' }]}>
                        {s.status === 'pending' && <Clock size={12} color="#D97706" />}
                        {s.status === 'confirmed' && <CheckCircle2 size={12} color="#059669" />}
                        {s.status === 'rejected' && <XCircle size={12} color="#DC2626" />}
                        <Text style={[styles.statusTxt, { color: s.status === 'pending' ? '#D97706' : s.status === 'confirmed' ? '#059669' : '#DC2626' }]}>
                          {s.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>

                    {isReceiver && s.status === 'pending' && (
                      <View style={styles.actionsContainer}>
                        <TouchableOpacity style={[styles.actionBtn, styles.rejectBtn]} onPress={() => handleAction(s.id, 'reject')}>
                          <Text style={styles.rejectTxt} allowFontScaling={false}>Reject</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.actionBtn, styles.confirmBtn]} onPress={() => handleAction(s.id, 'confirm')}>
                          <Text style={styles.confirmTxt} allowFontScaling={false}>Confirm Receipt</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
              
              {hasMore && (
                <TouchableOpacity style={styles.loadMore} onPress={loadMore}>
                  {loadingMore ? <ActivityIndicator color="#10B981" /> : <Text style={styles.loadMoreTxt}>Load More</Text>}
                </TouchableOpacity>
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingBottom: 16, paddingTop: 16 },
  backBtn: { marginRight: 16 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  filterRow: { marginBottom: 16 },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  filterActive: { backgroundColor: '#10B981', borderColor: '#10B981' },
  filterTxt: { fontSize: 14, fontWeight: '600' },
  filterTxtActive: { color: '#FFF' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 40, width: '100%', maxWidth: 600, alignSelf: 'center' },
  emptyState: { padding: 40, alignItems: 'center', justifyContent: 'center', opacity: 0.5 },
  emptyTxt: { marginTop: 16, fontSize: 16, fontWeight: '500' },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  desc: { fontSize: 15, fontWeight: '600', marginBottom: 4, lineHeight: 20 },
  amount: { fontSize: 22, fontWeight: '800', color: '#10B981', marginBottom: 4, marginTop: 2 },
  dateTxt: { fontSize: 12, fontWeight: '500' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, gap: 4, alignSelf: 'flex-start' },
  statusTxt: { fontSize: 11, fontWeight: '700' },
  actionsContainer: { flexDirection: 'row', gap: 8, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(148, 163, 184, 0.15)' },
  actionBtn: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  rejectBtn: { backgroundColor: '#FEF2F2' },
  rejectTxt: { color: '#EF4444', fontWeight: '700', fontSize: 13, textAlign: 'center' },
  confirmBtn: { backgroundColor: '#10B981' },
  confirmTxt: { color: '#FFF', fontWeight: '700', fontSize: 13, textAlign: 'center' },
  loadMore: { padding: 16, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#10B981', borderStyle: 'dashed', marginTop: 16 },
  loadMoreTxt: { color: '#10B981', fontWeight: '600' }
});