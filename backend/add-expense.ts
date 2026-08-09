import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";

// CORS Headers are required for React Native
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Define valid categories
const VALID_CATEGORIES = ['Food', 'Transport', 'Housing', 'Entertainment', 'Utilities', 'Shopping', 'Bill', 'Household', 'Other'];

interface Payer {
  user_id: string;
  amount_paid: number;
}

interface Split {
  user_id: string;
  amount_owed: number;
}

interface AddExpensePayload {
  group_id?: string;
  groupId?: string; 
  description: string;
  total_amount?: number;
  totalAmount?: number; 
  currency: string;
  category: string;
  notes?: string;
  receipt_url?: string;
  payers: (Payer & { userId?: string, amount?: number })[];
  splits: (Split & { userId?: string, amount?: number })[];
}

export default {
  fetch: async (req: Request) => {
    // Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeaders });
    }

    const handler = withSupabase({ auth: 'user' }, async (req, ctx) => {
      try {
        console.log("--- New Request Started: 'add-expense' ---");

        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized: Could not identify user.");

        const callerId = user.id;
        console.log(`DEBUG: Request initiated by user ID: ${callerId}`);

        const payload: AddExpensePayload = await req.json();
        
        let validGroupId = payload.group_id || payload.groupId;
        if (validGroupId === 'undefined' || validGroupId === 'null' || !validGroupId) {
          validGroupId = null; 
        }

        const totalAmount = payload.total_amount || payload.totalAmount;
        if (!totalAmount) throw new Error("Total expense amount is missing.");

        const { description, currency = 'USD', category, notes, receipt_url, payers, splits } = payload;

        // 1. Validate Category
        if (!VALID_CATEGORIES.includes(category)) {
          console.error(`DEBUG: Invalid category attempted: ${category}`);
          throw new Error(`Invalid category. Must be one of: ${VALID_CATEGORIES.join(', ')}`);
        }

        // 2. Validate Math & Normalize Payload Keys
        const normalizedPayers = (payers || []).map((p) => ({
          user_id: p.user_id || p.userId!,
          amount_paid: typeof p.amount_paid === 'number' ? p.amount_paid : p.amount!
        }));

        const normalizedSplits = (splits || []).map((s) => ({
          user_id: s.user_id || s.userId!,
          amount_owed: typeof s.amount_owed === 'number' ? s.amount_owed : s.amount!
        }));

        const totalPaid = normalizedPayers.reduce((sum, p) => sum + p.amount_paid, 0);
        const totalSplit = normalizedSplits.reduce((sum, s) => sum + s.amount_owed, 0);

        if (Math.abs(totalPaid - totalAmount) > 0.01 || Math.abs(totalSplit - totalAmount) > 0.01) {
          console.error(`DEBUG: Math mismatch. Total: ${totalAmount}, Paid: ${totalPaid}, Split: ${totalSplit}`);
          throw new Error(`The paid amounts and split amounts must equal the total expense amount (${totalAmount} ${currency}).`);
        }

        // 3. Validate User IDs
        const allInvolvedUserIds = [...new Set([
          ...normalizedPayers.map(p => p.user_id),
          ...normalizedSplits.map(s => s.user_id),
          callerId
        ])];

        if (validGroupId) {
          const { data: validMembers, error: membersError } = await ctx.supabaseAdmin
            .from('group_members')
            .select('user_id')
            .eq('group_id', validGroupId)
            .in('user_id', allInvolvedUserIds);

          if (membersError) throw membersError;
          if (validMembers.length !== allInvolvedUserIds.length) {
            throw new Error("Validation Failed: One or more users do not exist or do not belong to this group.");
          }
        } else {
          const { data: validUsers, error: usersError } = await ctx.supabaseAdmin
            .from('profiles')
            .select('id')
            .in('id', allInvolvedUserIds);
            
          if (usersError) throw usersError;
          if (validUsers.length !== allInvolvedUserIds.length) {
            throw new Error("Validation Failed: One or more users in this transaction do not have accounts.");
          }
        }

        // 4. Database Transactions
        console.log("DEBUG: Inserting master expense record...");
        
        // Fix: Explicitly create UUID and Date as the DB schema lacks defaults for these fields
        const newExpenseId = crypto.randomUUID();
        const currentDate = new Date().toISOString();

        const { data: expenseRecord, error: expenseError } = await ctx.supabaseAdmin
          .from('expenses')
          .insert({
            id: newExpenseId,
            created_at: currentDate,
            group_id: validGroupId,
            description,
            total_amount: totalAmount,
            currency,
            category,
            notes: notes || null,
            receipt_url: receipt_url || null
          })
          .select('id')
          .single();

        if (expenseError) throw expenseError;
        console.log(`DEBUG: Master expense inserted with ID: ${newExpenseId}`);

        const payersToInsert = normalizedPayers.map((p) => ({
          expense_id: newExpenseId,
          user_id: p.user_id,
          amount_paid: p.amount_paid
        }));

        const splitsToInsert = normalizedSplits.map((s) => ({
          expense_id: newExpenseId,
          user_id: s.user_id,
          amount_owed: s.amount_owed
        }));

        console.log("DEBUG: Inserting payers and splits arrays...");
        const [payerResult, splitResult] = await Promise.all([
          ctx.supabaseAdmin.from('expense_payers').insert(payersToInsert),
          ctx.supabaseAdmin.from('expense_splits').insert(splitsToInsert)
        ]);

        if (payerResult.error) throw payerResult.error;
        if (splitResult.error) throw splitResult.error;

        console.log("--- Expense successfully recorded! ---");
        return Response.json(
          { success: true, expense_id: newExpenseId },
          { headers: corsHeaders, status: 200 }
        );

      } catch (error: any) {
        console.error("--- Function Error ---", error.message);
        return Response.json(
          { error: error.message },
          { headers: corsHeaders, status: 400 }
        );
      }
    });

    return handler(req);
  },
};