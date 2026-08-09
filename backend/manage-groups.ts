import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ManageGroupPayload {
  action: 'create' | 'list' | 'details' | 'add_member' | 'remove_member';
  groupName?: string;
  memberIds?: string[];
  groupId?: string;
  memberId?: string;
}

// Helper Function: Automatically friends all members of a group with each other
async function ensureGroupFriendships(db: any, userIds: string[]) {
  if (!userIds || userIds.length < 2) return;

  try {
    // 1. Fetch profiles for everyone in the group to get names and emails
    const { data: profiles } = await db.from('profiles').select('id, name, email').in('id', userIds);
    if (!profiles || profiles.length === 0) return;
    
    const profileMap = new Map();
    profiles.forEach((p: any) => profileMap.set(p.id, p));

    // 2. Fetch existing friendships among these users to prevent duplicates
    const { data: existingFriends } = await db
      .from('friends')
      .select('user_id, friend_id')
      .in('user_id', userIds)
      .in('friend_id', userIds);

    const existingSet = new Set();
    (existingFriends || []).forEach((f: any) => existingSet.add(`${f.user_id}_${f.friend_id}`));

    // 3. Find missing bidirectional pairs
    const newFriendships: any[] = [];
    for (let i = 0; i < userIds.length; i++) {
      for (let j = i + 1; j < userIds.length; j++) {
        const u1 = userIds[i];
        const u2 = userIds[j];

        const p1 = profileMap.get(u1);
        const p2 = profileMap.get(u2);
        
        if (!p1 || !p2) continue;

        // Add u1 -> u2 if it doesn't exist
        if (!existingSet.has(`${u1}_${u2}`)) {
          newFriendships.push({
            user_id: u1,
            friend_id: u2,
            friend_name: p2.name,
            friend_email: p2.email
          });
        }
        // Add u2 -> u1 if it doesn't exist
        if (!existingSet.has(`${u2}_${u1}`)) {
          newFriendships.push({
            user_id: u2,
            friend_id: u1,
            friend_name: p1.name,
            friend_email: p1.email
          });
        }
      }
    }

    // 4. Batch insert all new friendships globally
    if (newFriendships.length > 0) {
      await db.from('friends').insert(newFriendships);
      console.log(`DEBUG: Auto-created ${newFriendships.length} new friendships for group members.`);
    }
  } catch (err) {
    console.error("DEBUG API ERROR [auto-friend]:", err);
  }
}

export default {
  fetch: async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    
    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized access attempt.");
        const callerId = user.id;
        
        const payload: ManageGroupPayload = await req.json();
        const { action, groupName, memberIds, groupId, memberId } = payload;
        
        const db = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_JWT') ?? ''
        );

        if (action === 'list') {
          const { data: userGroups } = await db.from('group_members').select('group_id').eq('user_id', callerId);
          const groupIds = (userGroups || []).map((g: any) => g.group_id);
          if (groupIds.length === 0) return Response.json({ success: true, groups: [] }, { headers: corsHeaders, status: 200 });

          const { data: groups } = await db.from('groups').select('id, name, group_members(count)').in('id', groupIds).order('created_at', { ascending: false });
          const formattedGroups = (groups || []).map((g: any) => ({
            id: g.id,
            name: g.name,
            membersCount: g.group_members[0]?.count || 1
          }));
          return Response.json({ success: true, groups: formattedGroups }, { headers: corsHeaders, status: 200 });
        }

        if (action === 'create') {
          if (!groupName) throw new Error("Group name required");
          const { data: groupData, error: groupError } = await db.from('groups').insert({ name: groupName }).select().single();
          if (groupError) throw groupError;

          const uniqueMemberIds = [...new Set([callerId, ...(memberIds || [])])];
          const membersToInsert = uniqueMemberIds.map(id => ({ group_id: groupData.id, user_id: id }));
          await db.from('group_members').insert(membersToInsert);

          // AUTO-FRIEND MAGIC: Cross-reference and automatically friend everyone added
          await ensureGroupFriendships(db, uniqueMemberIds);

          return Response.json({ success: true, group: groupData }, { headers: corsHeaders, status: 200 });
        }

        if (action === 'details') {
          if (!groupId) throw new Error("Group ID required");

          // 1. Get Group Core
          const { data: groupRes } = await db.from('groups').select('id, name').eq('id', groupId).single();
          
          // 2. Fix Zero-Members: Manually join profiles to bypass PostgREST foreign key reflection bugs
          const { data: rawMembers } = await db.from('group_members').select('user_id, joined_at').eq('group_id', groupId);
          const userIds = (rawMembers || []).map((m: any) => m.user_id);
          
          const { data: profiles } = await db.from('profiles').select('id, name, email').in('id', userIds);
          
          const richMembers = (rawMembers || []).map((m: any) => {
            const profile = (profiles || []).find((p: any) => p.id === m.user_id);
            return {
              user_id: m.user_id,
              joined_at: m.joined_at,
              profiles: profile || { id: m.user_id, name: 'Unknown User' }
            };
          });

          return Response.json({ 
            success: true, 
            group: groupRes, 
            members: richMembers
          }, { headers: corsHeaders, status: 200 });
        }

        if (action === 'add_member') {
          if (!groupId || !memberId) throw new Error("Group ID and Member ID required");
          const { error } = await db.from('group_members').insert({ group_id: groupId, user_id: memberId });
          if (error) throw error;

          // AUTO-FRIEND MAGIC: Fetch all current members in the group and friend them with the new user
          const { data: currentMembers } = await db.from('group_members').select('user_id').eq('group_id', groupId);
          if (currentMembers) {
            const allMemberIds = currentMembers.map((m: any) => m.user_id);
            await ensureGroupFriendships(db, allMemberIds);
          }

          return Response.json({ success: true, message: "Member Added" }, { headers: corsHeaders, status: 200 });
        }

        if (action === 'remove_member') {
          if (!groupId || !memberId) throw new Error("Group ID and Member ID required");
          const { error } = await db.from('group_members').delete().eq('group_id', groupId).eq('user_id', memberId);
          if (error) throw error;
          return Response.json({ success: true, message: "Member Removed" }, { headers: corsHeaders, status: 200 });
        }

        throw new Error("Invalid action specified.");
      } catch (error: any) {
        console.error("DEBUG API ERROR [manage-groups]:", error.message);
        return Response.json({ error: error.message }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  }
};