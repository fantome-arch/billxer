import { supabase } from '../supabase';

// --- BALANCES ---
export const apiGetBalances = async (payload: { group_id?: string; target_currency?: string } = {}) => {
  return await supabase.functions.invoke('get-balances', { body: payload });
};

// --- EXPENSES ---
export const apiAddExpense = async (payload: any) => {
  return await supabase.functions.invoke('add-expense', { body: payload });
};

export const apiGetExpenses = async (payload: { group_id?: string; non_group?: boolean; limit?: number; offset?: number }) => {
  return await supabase.functions.invoke('smart-worker', { body: payload });
};

// Wired safely through an edge function call to respect database locks
export const apiGetExpenseDetails = async (expense_id: string) => {
  return await supabase.functions.invoke('get-expense-details', { body: { expense_id } });
};

export const apiDeleteExpense = async (expenseId: string) => {
  return await supabase.functions.invoke('manage-expense', {
    body: { action: 'delete', expense_id: expenseId }
  });
};

export const apiEditExpense = async (payload: any) => {
  return await supabase.functions.invoke('manage-expense', {
    body: { action: 'edit', ...payload }
  });
};

// --- GROUPS ---
export const apiGetGroups = async () => {
  return await supabase.functions.invoke('manage-groups', { body: { action: 'list' } });
};

export const apiCreateGroup = async (groupName: string, memberIds: string[]) => {
  return await supabase.functions.invoke('manage-groups', { 
    body: { action: 'create', groupName, memberIds } 
  });
};

export const apiGetGroupDetails = async (groupId: string) => {
  return await supabase.functions.invoke('manage-groups', { 
    body: { action: 'details', groupId } 
  });
};

export const apiAddGroupMember = async (groupId: string, memberId: string) => {
  return await supabase.functions.invoke('manage-groups', { 
    body: { action: 'add_member', groupId, memberId } 
  });
};

export const apiRemoveGroupMember = async (groupId: string, memberId: string) => {
  return await supabase.functions.invoke('manage-groups', { 
    body: { action: 'remove_member', groupId, memberId } 
  });
};

// --- FRIENDS ---
export const apiGetFriends = async () => {
  return await supabase.functions.invoke('manage-friends', { body: { action: 'list' } });
};

export const apiAddFriend = async (friend_name: string, friend_email: string) => {
  return await supabase.functions.invoke('manage-friends', { 
    body: { action: 'add', friend_name, friend_email } 
  });
};

// --- SETTLEMENTS ---
export const apiGetSettlements = async (payload: { limit?: number; offset?: number; status?: string; group_id?: string }) => {
  return await supabase.functions.invoke('manage-settlements', { 
    body: { action: 'list', ...payload } 
  });
};

export const apiManageSettlement = async (payload: {
  action: 'initiate' | 'confirm' | 'reject';
  settlement_id?: string;
  group_id?: string;
  receiver_id?: string;
  amount?: number;
  currency?: string;
}) => {
  return await supabase.functions.invoke('manage-settlements', { body: payload });
};

export const apiDeleteAccount = async () => {
  return await supabase.functions.invoke('delete-account', { body: {} });
};
export const apiUpdateProfile = async (payload: { name?: string; avatar_url?: string }) => {
  return await supabase.functions.invoke('update-profile', { body: payload });
};
export const apiGetActivities = async (payload: { group_id?: string, limit?: number, offset?: number }) => {
  return await supabase.functions.invoke('group-activity-utils', {
    body: { action: 'fetch_activities', ...payload }
  });
};

export const apiUpdateGroupNotes = async (group_id: string, notes: string) => {
  return await supabase.functions.invoke('group-activity-utils', {
    body: { action: 'update_notes', group_id, notes }
  });
};
export const apiGetNotificationPrefs = async () => {
  return await supabase.functions.invoke('manage-notifications', {
    body: { action: 'get_prefs' }
  });
};

export const apiUpdateNotificationPrefs = async (preferences: any) => {
  return await supabase.functions.invoke('manage-notifications', {
    body: { action: 'update_prefs', preferences }
  });
};

export const apiRegisterPushToken = async (push_token: string) => {
  return await supabase.functions.invoke('manage-notifications', {
    body: { action: 'register_token', push_token }
  });
};
export const apiSendPushNotification = async (payload: {
  type: 'expense_added' | 'expense_edited' | 'expense_deleted' | 'settlement_request' | 'settlement_resolution' | 'debt_reminder' | 'friend_added';
  expense_id?: string;
  target_id?: string;
  group_id?: string;
  amount?: number;
  currency?: string;
  status?: 'confirmed' | 'rejected';
}) => {
  try {
    console.log("[apiSendPushNotification] Dispatching push notification payload:", payload);
    const response = await supabase.functions.invoke('send-notification', { 
      body: payload 
    });
    
    if (response.error) {
      console.error("[apiSendPushNotification] Edge Function Error:", response.error);
    }
    return response;
  } catch (error) {
    console.error("[apiSendPushNotification] Failed to trigger notification:", error);
    return { error };
  }
};

export const apiExportGroupData = async (payload: { group_id: string; type: string; range: string; currency: string }) => {
  return await supabase.functions.invoke('export-group-data', {
    body: payload
  });
};