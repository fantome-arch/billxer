import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Payload {
  expense_id: string;
}

export default {
  fetch: async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized");

        const { expense_id }: Payload = await req.json();
        if (!expense_id) throw new Error("Expense ID is required.");

        const db = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_JWT') ?? ''
        );

        // Fetch master expense record
        const { data: expense, error: expError } = await db
          .from('expenses')
          .select('*')
          .eq('id', expense_id)
          .single();

        if (expError || !expense) throw new Error("Expense not found.");

        // Fetch deep payers, splits, and user profiles concurrently
        const [payersRes, splitsRes, profilesRes] = await Promise.all([
          db.from('expense_payers').select('*').eq('expense_id', expense_id),
          db.from('expense_splits').select('*').eq('expense_id', expense_id),
          db.from('profiles').select('id, name')
        ]);

        const profilesMap = new Map((profilesRes.data || []).map(p => [p.id, p.name]));

        const richPayers = (payersRes.data || []).map(p => ({
          ...p,
          name: profilesMap.get(p.user_id) || 'Unknown User'
        }));

        const richSplits = (splitsRes.data || []).map(s => ({
          ...s,
          name: profilesMap.get(s.user_id) || 'Unknown User'
        }));

        return Response.json({
          success: true,
          expense: {
            ...expense,
            payers: richPayers,
            splits: richSplits
          }
        }, { headers: corsHeaders, status: 200 });

      } catch (error: any) {
        console.error("--- get-expense-details error ---", error.message);
        return Response.json({ error: error.message }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  }
};