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
        const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
        if (authError || !user) throw new Error("Unauthorized");
        const callerId = user.id;

        const payload = await req.json();
        const { action, expense_id, ...updateData } = payload;

        if (!expense_id) throw new Error("Expense ID is required");

        const db = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_JWT') ?? ''
        );

        // 1. Verify Involvement & Fetch Old Data
        const [expRes, payersRes, splitsRes] = await Promise.all([
          db.from('expenses').select('*').eq('id', expense_id).single(),
          db.from('expense_payers').select('user_id').eq('expense_id', expense_id),
          db.from('expense_splits').select('user_id').eq('expense_id', expense_id)
        ]);

        if (expRes.error || !expRes.data) throw new Error("Expense not found");
        
        const involvedUsers = [
          ...(payersRes.data || []).map((p: any) => p.user_id),
          ...(splitsRes.data || []).map((s: any) => s.user_id)
        ];

        if (!involvedUsers.includes(callerId)) {
          throw new Error("You are not authorized to modify this expense.");
        }

        const oldExpense = expRes.data;

        // Helper: Delete image from bucket
        const deleteReceiptImage = async (url: string) => {
          try {
            const urlParts = url.split('?')[0].split('/');
            const fileName = urlParts[urlParts.length - 1];
            if (fileName) await db.storage.from('photos').remove([fileName]);
          } catch (e) {
            console.error("Failed to delete image", e);
          }
        };

        if (action === 'delete') {
          if (oldExpense.receipt_url) await deleteReceiptImage(oldExpense.receipt_url);
          
          // Delete operations (Cascades if FK is set, but doing manual deletes to be safe)
          await db.from('expense_payers').delete().eq('expense_id', expense_id);
          await db.from('expense_splits').delete().eq('expense_id', expense_id);
          await db.from('expenses').delete().eq('id', expense_id);

          return Response.json({ success: true, message: "Expense deleted" }, { headers: corsHeaders });
        }

        if (action === 'edit') {
          // If receipt changed or was removed, delete the old one
          if (oldExpense.receipt_url && oldExpense.receipt_url !== updateData.receipt_url) {
            await deleteReceiptImage(oldExpense.receipt_url);
          }

          // Update main expense
          const { error: expUpdateErr } = await db.from('expenses').update({
            description: updateData.description,
            total_amount: updateData.total_amount,
            category: updateData.category,
            notes: updateData.notes,
            receipt_url: updateData.receipt_url
          }).eq('id', expense_id);

          if (expUpdateErr) throw expUpdateErr;

          // Replace Payers & Splits
          if (updateData.payers && updateData.splits) {
            await db.from('expense_payers').delete().eq('expense_id', expense_id);
            await db.from('expense_splits').delete().eq('expense_id', expense_id);

            const newPayers = updateData.payers.map((p: any) => ({ ...p, expense_id }));
            const newSplits = updateData.splits.map((s: any) => ({ ...s, expense_id }));

            await Promise.all([
              db.from('expense_payers').insert(newPayers),
              db.from('expense_splits').insert(newSplits)
            ]);
          }

          return Response.json({ success: true, message: "Expense updated" }, { headers: corsHeaders });
        }

        throw new Error("Invalid action");
      } catch (error: any) {
        return Response.json({ error: error.message }, { headers: corsHeaders, status: 400 });
      }
    });

    return handler(req);
  }
};