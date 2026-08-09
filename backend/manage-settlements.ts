import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export default {
  fetch: async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        console.log(`[manage-settlements] Received request`);
        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        
        if (authError || !user) {
          console.error("[manage-settlements] Unauthorized", authError);
          throw new Error("Unauthorized");
        }
        const callerId = user.id;

        const payload = await req.json();
        const { action, settlement_id, group_id, receiver_id, amount, currency = 'USD', limit = 20, offset = 0, status } = payload;
        
        console.log(`[manage-settlements] Action: ${action}, Caller: ${callerId}`);

        const db = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_JWT') ?? ''
        );

        // --- INITIATE ---
        if (action === 'initiate') {
          console.log(`[manage-settlements] Initiating settlement to ${receiver_id} for ${amount}`);
          if (!receiver_id || !amount) throw new Error("Receiver and amount required");
          
          const { error } = await db.from('settlements').insert({
            group_id: group_id || null,
            sender_id: callerId,
            receiver_id,
            amount,
            currency,
            status: 'pending',
            created_at: new Date().toISOString()
          });
          
          if (error) {
            console.error("[manage-settlements] Initiate error:", error);
            throw error;
          }
          return Response.json({ success: true, message: "Settlement requested" }, { headers: corsHeaders });
        }

        // --- LIST ---
        if (action === 'list') {
          console.log(`[manage-settlements] Listing settlements for user`);
          let query = db.from('settlements')
            .select(`
              *,
              sender:profiles!settlements_sender_id_fkey(name),
              receiver:profiles!settlements_receiver_id_fkey(name)
            `);

          // Filter by involvement
          query = query.or(`sender_id.eq.${callerId},receiver_id.eq.${callerId}`);

          // Filter by group if requested
          if (group_id) {
            query = query.eq('group_id', group_id);
          }

          // Filter by status if requested
          if (status && status !== 'all') {
            query = query.eq('status', status);
          }

          const { data, error } = await query
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);

          if (error) {
            console.error("[manage-settlements] List error:", error);
            throw error;
          }
          return Response.json({ success: true, settlements: data || [] }, { headers: corsHeaders });
        }

        // --- CONFIRM ---
        if (action === 'confirm') {
          console.log(`[manage-settlements] Confirming settlement ${settlement_id}`);
          if (!settlement_id) throw new Error("Settlement ID required");

          const { data: settlement, error: fetchErr } = await db.from('settlements').select('*').eq('id', settlement_id).single();
          if (fetchErr) {
             console.error("[manage-settlements] Error fetching settlement:", fetchErr);
             throw fetchErr;
          }
          
          if (!settlement || settlement.status !== 'pending') throw new Error("Invalid settlement");
          if (settlement.receiver_id !== callerId) throw new Error("Only the receiver can confirm");

          // 1. Mark as confirmed
          console.log(`[manage-settlements] Updating status to confirmed`);
          const { error: updateErr } = await db.from('settlements').update({ status: 'confirmed' }).eq('id', settlement_id);
          if (updateErr) {
             console.error("[manage-settlements] Error updating settlement status:", updateErr);
             throw updateErr;
          }

          // Note: We deliberately DO NOT insert a dummy expense here anymore. 
          // The balance calculation API dynamically handles confirmed rows in the `settlements` table directly.

          console.log(`[manage-settlements] Settlement confirmed successfully`);
          return Response.json({ success: true, message: "Settlement confirmed" }, { headers: corsHeaders });
        }

        // --- REJECT ---
        if (action === 'reject') {
          console.log(`[manage-settlements] Rejecting settlement ${settlement_id}`);
          if (!settlement_id) throw new Error("Settlement ID required");
          
          const { data: settlement } = await db.from('settlements').select('receiver_id').eq('id', settlement_id).single();
          if (settlement?.receiver_id !== callerId) throw new Error("Only the receiver can reject");

          const { error: rejectErr } = await db.from('settlements').update({ status: 'rejected' }).eq('id', settlement_id);
          if (rejectErr) {
             console.error("[manage-settlements] Error rejecting settlement:", rejectErr);
             throw rejectErr;
          }
          
          return Response.json({ success: true, message: "Settlement rejected" }, { headers: corsHeaders });
        }

        throw new Error("Invalid action");
      } catch (error: any) {
        console.error("[manage-settlements] Catch Block Error:", error.message || error);
        return Response.json({ error: error.message || "An unexpected error occurred" }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  }
};