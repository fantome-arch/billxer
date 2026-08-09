import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface FriendPayload {
  action: 'add' | 'list';
  friend_name?: string;
  friend_email?: string;
}

export default {
  fetch: async (req: Request) => {
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeaders });
    }

    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        console.log("--- New Request Started: 'manage-friends' ---");
        
        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized: Could not identify user.");
        
        const callerId = user.id;
        const callerEmail = user.email;
        // Derive the caller's name for the reverse-friendship insertion
        const callerName = user.user_metadata?.full_name || user.user_metadata?.name || callerEmail?.split('@')[0];

        const payload: FriendPayload = await req.json().catch(() => ({ action: 'list' }));
        const { action, friend_name, friend_email } = payload;

        const supabaseAdmin = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        );

        // ACTION: LIST FRIENDS
        if (action === 'list') {
          console.log(`DEBUG: Listing friends for user ${callerId}`);
          const { data: friendsList, error: listError } = await supabaseAdmin
            .from('friends')
            .select('id, friend_id, friend_name, friend_email')
            .eq('user_id', callerId);

          if (listError) throw listError;
          return Response.json({ success: true, friends: friendsList }, { headers: corsHeaders, status: 200 });
        }

        // ACTION: ADD FRIEND (BIDIRECTIONAL)
        if (action === 'add') {
          if (!friend_name) throw new Error("Friend name is required.");
          if (!friend_email) throw new Error("Email address is required to add a friend.");

          console.log(`DEBUG: User ${callerId} adding friend: ${friend_name} (${friend_email})`);
          
          let matchedFriendId: string | null = null;
          let actualFriendName = friend_name;

          // Resolve Email to Account
          const { data: matchedProfile } = await supabaseAdmin
            .from('profiles')
            .select('id, name')
            .eq('email', friend_email)
            .maybeSingle();

          if (matchedProfile) {
            matchedFriendId = matchedProfile.id;
            actualFriendName = matchedProfile.name || friend_name;
          } else {
            const { data: userAuthRecord } = await supabaseAdmin
              .rpc('get_user_id_by_email', { email_input: friend_email });
            if (userAuthRecord) matchedFriendId = userAuthRecord;
          }

          if (!matchedFriendId) {
             throw new Error(`We couldn't find a user with the email '${friend_email}'. They need to create a Billxer account first!`);
          }

          if (matchedFriendId === callerId) {
             throw new Error("You cannot add yourself as a friend.");
          }

          // Check if already friends
          const { data: existingFriend } = await supabaseAdmin
            .from('friends')
            .select('id')
            .eq('user_id', callerId)
            .eq('friend_id', matchedFriendId)
            .maybeSingle();

          if (existingFriend) {
            throw new Error("This person is already in your friends list.");
          }

          console.log("DEBUG: Inserting bidirectional friend rows...");
          
          // Insert both sides of the friendship simultaneously
          const { error: insertError } = await supabaseAdmin
            .from('friends')
            .insert([
              {
                user_id: callerId,
                friend_id: matchedFriendId,
                friend_name: actualFriendName,
                friend_email: friend_email
              },
              {
                user_id: matchedFriendId,
                friend_id: callerId,
                friend_name: callerName,
                friend_email: callerEmail
              }
            ]);

          if (insertError) throw insertError;
          
          return Response.json({ success: true }, { headers: corsHeaders, status: 200 });
        }

        throw new Error("Invalid action specified.");
      } catch (error: any) {
        console.error("--- Function Error ---", error.message);
        return Response.json({ error: error.message }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  },
};