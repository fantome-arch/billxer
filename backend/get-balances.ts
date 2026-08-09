import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface BalanceRequestPayload {
  group_id?: any;
  target_currency?: string;
}

export default {
  fetch: async (req: Request) => {
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeaders });
    }

    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        console.log("--- get-balances started ---");

        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized: Could not identify user.");
        const callerId = user.id;

        const payload: BalanceRequestPayload = await req.json().catch(() => ({}));
        let { group_id, target_currency = 'USD' } = payload;
        
        if (typeof group_id === 'object' && group_id !== null) {
          group_id = group_id.group_id || group_id.groupId || undefined;
        }
        if (group_id === '[object Object]' || group_id === '') {
          group_id = undefined;
        }

        const upperCurrency = target_currency.toUpperCase();

        let LIVE_RATES: Record<string, number> = { USD: 1.0 };
        try {
          const rateResponse = await fetch('https://open.er-api.com/v6/latest/USD');
          if (rateResponse.ok) LIVE_RATES = (await rateResponse.json()).rates;
        } catch {
          console.warn("DEBUG: Forex unreachable, using 1:1 fallback");
        }

        if (!LIVE_RATES[upperCurrency]) throw new Error(`Currency '${upperCurrency}' is not supported.`);
        const displayRateToUSD = LIVE_RATES[upperCurrency];
        const convertToUSD = (amount: number, currency: string) => amount / (LIVE_RATES[currency.toUpperCase()] || 1.0);

        const db = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_JWT') ?? '',
          { auth: { autoRefreshToken: false, persistSession: false } }
        );

        let memberIds: string[] = [];
        const profilesMap: Record<string, string> = {};

        if (group_id) {
          const { data: members, error: memError } = await db.from('group_members').select('user_id, profiles(name)').eq('group_id', group_id);
          if (memError) throw new Error(`group_members query failed: ${memError.message}`);

          const isMember = members!.some((m: any) => m.user_id === callerId);
          if (!isMember) throw new Error("Access Denied: You are not a member of this group.");

          memberIds = members!.map((m: any) => m.user_id);
          members!.forEach((m: any) => { if (m.profiles) profilesMap[m.user_id] = m.profiles.name; });
        } else {
          const { data: callerProfile } = await db.from('profiles').select('id, name').eq('id', callerId).maybeSingle();
          if (callerProfile) profilesMap[callerId] = (callerProfile as any).name;
          memberIds = [callerId];
        }

        let expenseIds: string[] = [];
        const expenseCurrencyMap: Record<string, string> = {};

        if (group_id) {
          const { data: groupExpenses } = await db.from('expenses').select('id, currency').eq('group_id', group_id);
          groupExpenses?.forEach((e: any) => {
            expenseIds.push(e.id);
            expenseCurrencyMap[e.id] = e.currency.toUpperCase();
          });
        } else {
          const [payerLookup, splitLookup] = await Promise.all([
            db.from('expense_payers').select('expense_id').eq('user_id', callerId),
            db.from('expense_splits').select('expense_id').eq('user_id', callerId),
          ]);
          const uniqueExpenseIds = [...new Set([
            ...(payerLookup.data?.map((e: any) => e.expense_id) ?? []),
            ...(splitLookup.data?.map((e: any) => e.expense_id) ?? []),
          ])];
          if (uniqueExpenseIds.length > 0) {
            const { data: expenseDetails } = await db.from('expenses').select('id, currency').in('id', uniqueExpenseIds);
            expenseDetails?.forEach((e: any) => {
              expenseIds.push(e.id);
              expenseCurrencyMap[e.id] = e.currency.toUpperCase();
            });
            const [allPayers, allSplits] = await Promise.all([
              db.from('expense_payers').select('user_id').in('expense_id', uniqueExpenseIds),
              db.from('expense_splits').select('user_id').in('expense_id', uniqueExpenseIds),
            ]);
            memberIds = [...new Set([
              ...(allPayers.data?.map((p: any) => p.user_id) ?? []),
              ...(allSplits.data?.map((s: any) => s.user_id) ?? []),
              callerId,
            ])];
          }
        }

        const netBalancesUSD: Record<string, number> = {};
        memberIds.forEach(id => { netBalancesUSD[id] = 0; });

        const [payersRes, splitsRes, settlementsRes] = await Promise.all([
          expenseIds.length > 0 ? db.from('expense_payers').select('expense_id, user_id, amount_paid').in('expense_id', expenseIds) : Promise.resolve({ data: [] }),
          expenseIds.length > 0 ? db.from('expense_splits').select('expense_id, user_id, amount_owed').in('expense_id', expenseIds) : Promise.resolve({ data: [] }),
          (() => {
            let q = db.from('settlements').select('sender_id, receiver_id, amount, currency').eq('status', 'confirmed');
            return group_id ? q.eq('group_id', group_id) : q.or(`sender_id.eq.${callerId},receiver_id.eq.${callerId}`);
          })(),
        ]);

        payersRes.data?.forEach((p: any) => {
          const usd = convertToUSD(Number(p.amount_paid), expenseCurrencyMap[p.expense_id] || 'USD');
          netBalancesUSD[p.user_id] = (netBalancesUSD[p.user_id] ?? 0) + usd;
        });
        splitsRes.data?.forEach((s: any) => {
          const usd = convertToUSD(Number(s.amount_owed), expenseCurrencyMap[s.expense_id] || 'USD');
          netBalancesUSD[s.user_id] = (netBalancesUSD[s.user_id] ?? 0) - usd;
        });
        settlementsRes.data?.forEach((s: any) => {
          const usd = convertToUSD(Number(s.amount), s.currency);
          netBalancesUSD[s.sender_id] = (netBalancesUSD[s.sender_id] ?? 0) + usd;
          netBalancesUSD[s.receiver_id] = (netBalancesUSD[s.receiver_id] ?? 0) - usd;
        });

        const missingIds = Object.keys(netBalancesUSD).filter(id => !profilesMap[id]);
        if (missingIds.length > 0) {
          const { data: extraProfiles } = await db.from('profiles').select('id, name').in('id', missingIds);
          extraProfiles?.forEach((p: any) => { profilesMap[p.id] = p.name; });
        }

        const finalBalances = Object.keys(netBalancesUSD).map(userId => ({
          user_id: userId,
          name: profilesMap[userId] || 'Unknown User',
          net_balance: parseFloat((netBalancesUSD[userId] * displayRateToUSD).toFixed(2)),
        }));

        const debtors = finalBalances.filter(b => b.net_balance < -0.01).map(b => ({ ...b, net_balance: Math.abs(b.net_balance) }));
        const creditors = finalBalances.filter(b => b.net_balance > 0.01).map(b => ({ ...b }));
        const simplifiedTransactions: any[] = [];
        let dIdx = 0, cIdx = 0;
        
        while (dIdx < debtors.length && cIdx < creditors.length) {
          const debtor = debtors[dIdx];
          const creditor = creditors[cIdx];
          const amount = parseFloat(Math.min(debtor.net_balance, creditor.net_balance).toFixed(2));
          simplifiedTransactions.push({
            from_user_id: debtor.user_id, from_name: debtor.name,
            to_user_id: creditor.user_id, to_name: creditor.name,
            amount, currency: upperCurrency,
          });
          debtor.net_balance -= amount;
          creditor.net_balance -= amount;
          if (debtor.net_balance < 0.01) dIdx++;
          if (creditor.net_balance < 0.01) cIdx++;
        }

        // --- NEW: SECURELY FETCH NON-GROUP EXPENSES ---
        let nonGroupExpenses: any[] = [];
        try {
          const [myPayers, mySplits] = await Promise.all([
            db.from('expense_payers').select('expense_id').eq('user_id', callerId),
            db.from('expense_splits').select('expense_id').eq('user_id', callerId)
          ]);
          
          const myExpIds = [...new Set([
            ...(myPayers.data?.map(e => e.expense_id) || []),
            ...(mySplits.data?.map(e => e.expense_id) || [])
          ])];

          if (myExpIds.length > 0) {
            const { data: myExps } = await db.from('expenses').select('*').in('id', myExpIds);
            if (myExps) {
              // We filter out any group expenses safely on the backend
              nonGroupExpenses = myExps
                .filter(e => e.group_id === null)
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                .slice(0, 5); // Limit top 5 for the dashboard
            }
          }
        } catch (err) {
          console.error("Non-group fetch error", err);
        }

        console.log("--- get-balances completed successfully ---");
        return Response.json(
          { 
            currency: upperCurrency, 
            balances: finalBalances, 
            suggested_settlements: simplifiedTransactions,
            non_group_expenses: nonGroupExpenses
          },
          { headers: corsHeaders, status: 200 }
        );

      } catch (error: any) {
        console.error("--- get-balances error ---", error.message);
        return Response.json({ error: error.message }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  },
};