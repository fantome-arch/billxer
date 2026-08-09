import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface GetExpensesPayload {
  group_id?: string;
  non_group?: boolean;
  limit?: number;
  offset?: number;
}

export default {
  fetch: async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        console.log("--- get-expenses started ---");

        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized");
        const callerId = user.id;

        const payload: GetExpensesPayload = await req.json().catch(() => ({}));
        const { group_id, non_group, limit = 20, offset = 0 } = payload;

        const db = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_JWT') ?? ''
        );

        let targetExpenseIds: string[] = [];

        // 1. Find which expenses to fetch
        if (group_id) {
          const { data: exps } = await db.from('expenses').select('id').eq('group_id', group_id).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
          targetExpenseIds = (exps || []).map(e => e.id);
        } else if (non_group) {
          const [payerRes, splitRes] = await Promise.all([
            db.from('expense_payers').select('expenses!inner(id, created_at, group_id)').eq('user_id', callerId).is('expenses.group_id', null),
            db.from('expense_splits').select('expenses!inner(id, created_at, group_id)').eq('user_id', callerId).is('expenses.group_id', null)
          ]);
          
          const uniqueIds = new Set<string>();
          payerRes.data?.forEach((r: any) => { if(r.expenses?.id) uniqueIds.add(r.expenses.id); });
          splitRes.data?.forEach((r: any) => { if(r.expenses?.id) uniqueIds.add(r.expenses.id); });
          
          targetExpenseIds = Array.from(uniqueIds);
        }

        if (targetExpenseIds.length === 0) {
          return Response.json({ success: true, expenses: [] }, { headers: corsHeaders, status: 200 });
        }

        // 2. Fetch Master Expenses
        const { data: rawExpenses } = await db
          .from('expenses')
          .select('*')
          .in('id', targetExpenseIds)
          .order('created_at', { ascending: false });

        // 3. Fetch Deep Details (Payers, Splits, and Profile Names)
        const [payers, splits, profilesRes] = await Promise.all([
          db.from('expense_payers').select('*').in('expense_id', targetExpenseIds),
          db.from('expense_splits').select('*').in('expense_id', targetExpenseIds),
          db.from('profiles').select('id, name')
        ]);

        const profilesMap = new Map((profilesRes.data || []).map(p => [p.id, p.name]));

        // 4. Assemble rich expense objects
        const richExpenses = (rawExpenses || []).map(exp => {
          const expPayers = (payers.data || []).filter(p => p.expense_id === exp.id).map(p => ({
            ...p,
            name: profilesMap.get(p.user_id) || 'Unknown'
          }));
          
          const expSplits = (splits.data || []).filter(s => s.expense_id === exp.id).map(s => ({
            ...s,
            name: profilesMap.get(s.user_id) || 'Unknown'
          }));

          return {
            ...exp,
            payers: expPayers,
            splits: expSplits
          };
        });

        // Manual sorting and limiting for non-group (since unique IDs were gathered dynamically)
        let finalExpenses = richExpenses;
        if (non_group) {
          finalExpenses = richExpenses
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .slice(offset, offset + limit);
        }

        return Response.json({ success: true, expenses: finalExpenses }, { headers: corsHeaders, status: 200 });

      } catch (error: any) {
        console.error("--- get-expenses error ---", error.message);
        return Response.json({ error: error.message }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  }
};