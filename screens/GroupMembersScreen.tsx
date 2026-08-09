import React, { useState, useEffect, useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, UserPlus, UserMinus, Plus, LogOut } from 'lucide-react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetFriends, apiAddGroupMember, apiRemoveGroupMember, apiLeaveGroup, apiGetGroupDetails, apiGetBalances } from '../services/api';
import { supabase } from '../supabase';

export default function GroupMembersScreen() {
  const { isDark, currencySymbol, formatAmount } = useContext(ThemeContext);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { groupId, groupName, isOwner } = route.params;

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [allBalances, setAllBalances] = useState<any[]>([]);
  const [myId, setMyId] = useState('');

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
  };

  const loadData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setMyId(user.id);

      const [groupRes, balancesRes, friendsRes] = await Promise.all([
        apiGetGroupDetails(groupId),
        apiGetBalances({ group_id: groupId }),
        apiGetFriends()
      ]);

      if (groupRes.data && groupRes.data.success) {
        setMembers(groupRes.data.members || []);
      }

      if (balancesRes.data) {
        setAllBalances(balancesRes.data.balances || []);
      }

      if (friendsRes.data) {
        const friendList = friendsRes.data.friends || friendsRes.data || [];
        const currentMemberIds = (groupRes.data?.members || []).map((m: any) => m.profiles?.id || m.user_id);
        setFriends(friendList.filter((f: any) => !currentMemberIds.includes(f.friend_id)));
      }
    } catch (err) {
      console.error("Error loading group members:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [groupId]);

  const handleAddMember = async (friendId: string) => {
    try {
      const { data, error } = await apiAddGroupMember(groupId, friendId);
      if (error || !data?.success) throw new Error(data?.error || "Failed to add member");
      Alert.alert("Success", "Member added.");
      loadData();
    } catch (err: any) {
      Alert.alert("Error", err.message);
    }
  };

  const handleRemoveMember = (memberId: string, memberName: string) => {
    if (!isOwner) {
      Alert.alert("Permission Denied", "Only the group owner can remove members.");
      return;
    }

    const targetBalance = allBalances.find(b => b.user_id === memberId)?.net_balance || 0;
    if (Math.abs(targetBalance) > 0.01) {
      Alert.alert("Cannot Remove", `${memberName} has an unsettled balance of ${currencySymbol}${formatAmount(targetBalance)}. They must settle up first.`);
      return;
    }

    Alert.alert("Remove Member", `Remove ${memberName} from this group?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => {
        try {
          const { data, error } = await apiRemoveGroupMember(groupId, memberId);
          if (error || !data?.success) throw new Error(data?.error || "Failed to remove member");
          loadData();
        } catch (err: any) {
          Alert.alert("Error", err.message);
        }
      }}
    ]);
  };

  const handleLeaveGroup = () => {
    const myBal = allBalances.find(b => b.user_id === myId)?.net_balance || 0;
    
    // STRICT RULE: Cannot leave if you owe or are owed money
    if (Math.abs(myBal) > 0.01) {
      Alert.alert("Cannot Leave", `You have an unsettled balance of ${currencySymbol}${formatAmount(myBal)}. You must settle up with the group first to keep the math intact.`);
      return;
    }

    Alert.alert("Leave Group", "Are you sure you want to leave this group? This action cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave Group", style: "destructive", onPress: async () => {
        try {
          setLoading(true);
          const { data, error } = await apiLeaveGroup(groupId);
          if (error || !data?.success) throw new Error(data?.error || "Failed to leave group");
          
          // Eject user back to Dashboard
          navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
        } catch (err: any) {
          setLoading(false);
          Alert.alert("Error", err.message);
        }
      }}
    ]);
  };

  if (loading) return <View style={[styles.centerContainer, themeStyles.container]}><ActivityIndicator size="large" color="#10B981" /></View>;

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, themeStyles.iconBackground]}>
          <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} allowFontScaling={false}>Manage Members</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionTitle, themeStyles.textPrimary]}>Current Members ({members.length})</Text>
        {members.map(m => {
          const profile = m.profiles || {};
          const memberBal = allBalances.find(b => b.user_id === profile.id)?.net_balance || 0;
          const isMe = profile.id === myId;

          return (
            <View key={profile.id || m.user_id} style={[styles.rowCard, themeStyles.cardBackground]}>
              <View style={styles.rowInfo}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{(profile.name || 'U').charAt(0)}</Text></View>
                <View>
                  <Text style={[styles.rowName, themeStyles.textPrimary]}>{profile.name} {isMe ? "(You)" : ""}</Text>
                  <Text style={[styles.rowSub, themeStyles.textSecondary]}>Balance: {memberBal < 0 ? '-' : memberBal > 0 ? '+' : ''}{currencySymbol}{formatAmount(memberBal)}</Text>
                </View>
              </View>
              {isOwner && !isMe && (
                <TouchableOpacity onPress={() => handleRemoveMember(profile.id || m.user_id, profile.name)} style={styles.removeBtn}>
                  <UserMinus size={20} color="#EF4444" />
                </TouchableOpacity>
              )}
            </View>
          );
        })}

        {isOwner && (
          <>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, themeStyles.textPrimary, { marginBottom: 0 }]}>Add Friends to Group</Text>
            </View>

            <TouchableOpacity 
              style={styles.inviteButton} 
              onPress={() => navigation.navigate('MainTabs', { screen: 'Friends', params: { openAddFriend: true } })}
            >
              <UserPlus size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.inviteButtonText}>Invite New Friends</Text>
            </TouchableOpacity>

            {friends.length === 0 ? (
              <Text style={[styles.emptyText, themeStyles.textSecondary]}>You have no other existing friends to add.</Text>
            ) : (
              friends.map(f => (
                <View key={f.id} style={[styles.rowCard, themeStyles.cardBackground]}>
                  <View style={styles.rowInfo}>
                    <Text style={[styles.rowName, themeStyles.textPrimary]}>{f.friend_name}</Text>
                  </View>
                  <TouchableOpacity onPress={() => handleAddMember(f.friend_id)} style={styles.addBtn}>
                    <Plus size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </>
        )}

        {/* Danger Zone */}
        <View style={{ marginTop: 40 }}>
          <Text style={[styles.sectionTitle, { color: '#EF4444' }]}>Danger Zone</Text>
          <TouchableOpacity style={styles.leaveGroupButton} onPress={handleLeaveGroup}>
            <LogOut size={18} color="#EF4444" style={{ marginRight: 8 }} />
            <Text style={styles.leaveGroupText}>Leave Group</Text>
          </TouchableOpacity>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center' },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 40 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 32, marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16 },
  rowCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  rowInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#3B82F6', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  avatarText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
  rowName: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  rowSub: { fontSize: 13, fontWeight: '500' },
  removeBtn: { padding: 8, backgroundColor: '#FEF2F2', borderRadius: 12 },
  addBtn: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#10B981', justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontSize: 15, fontStyle: 'italic', marginTop: 8 },
  inviteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#10B981', paddingHorizontal: 20, paddingVertical: 14, borderRadius: 16, marginBottom: 16 },
  inviteButtonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 16 },
  leaveGroupButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(239, 68, 68, 0.1)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)', paddingHorizontal: 20, paddingVertical: 16, borderRadius: 16 },
  leaveGroupText: { color: '#EF4444', fontWeight: '700', fontSize: 16 }
});