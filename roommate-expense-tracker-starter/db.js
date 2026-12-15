/*
 * db.js — Data Layer for Roommate Expense Tracker
 *
 * RIGHT NOW: This file stores roommates, expenses, and expense_splits in plain JavaScript arrays.
 * Reloading the page wipes every change.
 *
 * YOUR GOAL (with your AI coding tool):
 * Replace the in-memory functions below with real Supabase queries using:
 *   const client = window.supabase.createClient(
 *     window.APP_CONFIG.SUPABASE_URL,
 *     window.APP_CONFIG.SUPABASE_ANON_KEY
 *   );
 *
 * IMPORTANT CONTRACT:
 * Keep the window.AppDB method names and return shapes the same so app.js and the
 * DB Inspector work without rewriting the whole UI:
 *   - Every mutation returns { ok: true, data } or { ok: false, error: { code, message, details } }
 *   - Do NOT add fake client-side duplicate/delete checks here; let PostgreSQL constraints enforce them
 *     and return the real Supabase error object so you can see it in the app and DB Inspector.
 *   - If Supabase is configured in config.js but unreachable (for example, paused after 7 days on the
 *     Free plan), set mode to "offline" so the app can display a helpful banner.
 */

(function () {

  let client = null;
  let mode = "mock";
  let statusMessage = "Supabase not configured.";

  let lastLog = {
    ok: true,
    action: "INIT",
    message: "Database initialization pending."
  };

  function recordLog(ok, action, message) {
    lastLog = {
      ok,
      action,
      message,
      at: new Date().toLocaleTimeString()
    };
  }

  function handleError(error, action) {
    recordLog(false, action, error.message || "Database operation failed.");

    return {
      ok: false,
      error
    };
  }

  function success(data, action, message) {
    recordLog(true, action, message);

    return {
      ok: true,
      data
    };
  }

  async function fetchAllTables() {

    const [roommates, expenses, splits] = await Promise.all([
      client.from("roommates").select("*").order("id"),
      client.from("expenses").select("*").order("id"),
      client.from("expense_splits").select("*").order("id")
    ]);

    if (roommates.error) throw roommates.error;
    if (expenses.error) throw expenses.error;
    if (splits.error) throw splits.error;

    return {
      roommates: roommates.data || [],
      expenses: expenses.data || [],
      expense_splits: splits.data || []
    };
  }

  window.AppDB = {

    // =====================================
    // INITIALIZE SUPABASE
    // =====================================

    async init() {

      const config = window.APP_CONFIG || {};

      if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {

        mode = "mock";

        statusMessage = "Supabase credentials are missing in config.js.";

        recordLog(false, "INIT", statusMessage);

        return {
          mode,
          message: statusMessage
        };
      }

      try {

        client = window.supabase.createClient(
          config.SUPABASE_URL,
          config.SUPABASE_ANON_KEY
        );

        // Test database connection
        const { error } = await client
          .from("roommates")
          .select("id")
          .limit(1);

        if (error) throw error;

        mode = "supabase";

        statusMessage = "Connected successfully to Supabase PostgreSQL.";

        recordLog(true, "CONNECT", statusMessage);

      } catch (error) {

        mode = "offline";

        statusMessage =
          "Supabase unreachable. Check your internet connection, project status, credentials and RLS policies.";

        recordLog(false, "CONNECT", error.message);

      }

      return {
        mode,
        message: statusMessage
      };
    },

    // =====================================
    // GET STATUS
    // =====================================

    getStatus() {

      return {
        mode,
        message: statusMessage,
        lastLog
      };

    },

    // =====================================
    // GET ALL RECORDS
    // =====================================

    async getAll() {

      try {

        const data = await fetchAllTables();

        return {
          ok: true,
          data
        };

      } catch (error) {

        return handleError(error, "SELECT ALL TABLES");

      }

    },

    // =====================================
    // CREATE ROOMMATE
    // =====================================

    async createRoommate({ name, email, room_label }) {

      try {

        const { data, error } = await client
          .from("roommates")
          .insert({
            name: (name || "").trim(),
            email: (email || "").trim(),
            room_label: (room_label || "").trim()
          })
          .select()
          .single();

        if (error) throw error;

        return success(
          data,
          "INSERT roommates",
          `Created roommate #${data.id}.`
        );

      } catch (error) {

        return handleError(error, "INSERT roommates");

      }

    },

    // =====================================
    // RENAME ROOMMATE
    // =====================================

    async renameRoommate(id, newName) {

      try {

        const { data, error } = await client
          .from("roommates")
          .update({
            name: (newName || "").trim()
          })
          .eq("id", id)
          .select()
          .single();

        if (error) throw error;

        return success(
          data,
          "UPDATE roommates",
          `Renamed roommate #${id}.`
        );

      } catch (error) {

        return handleError(error, "UPDATE roommates");

      }

    },

    // =====================================
    // DELETE ROOMMATE
    // =====================================

    async deleteRoommate(id) {

      try {

        const { data, error } = await client
          .from("roommates")
          .delete()
          .eq("id", id)
          .select()
          .single();

        if (error) throw error;

        return success(
          data,
          "DELETE roommates",
          `Deleted roommate #${id}.`
        );

      } catch (error) {

        return handleError(error, "DELETE roommates");

      }

    },

    // =====================================
    // CREATE EXPENSE + SPLITS
    // =====================================

    async createExpense({
      paid_by,
      description,
      category,
      amount,
      expense_date,
      split_roommate_ids
    }) {

      let createdExpense = null;

      try {

        const parsedAmount = Number(amount);
        const parsedPayer = Number(paid_by);

        // Insert expense
        const { data: expense, error: expenseError } = await client
          .from("expenses")
          .insert({
            paid_by: parsedPayer,
            description: (description || "").trim(),
            category: (category || "").trim() || null,
            amount: parsedAmount,
            expense_date: expense_date || undefined
          })
          .select()
          .single();

        if (expenseError) throw expenseError;

        createdExpense = expense;

        // Calculate equal shares in cents
        const ids = Array.isArray(split_roommate_ids)
          ? split_roommate_ids
          : [];

        const totalCents = Math.round(parsedAmount * 100);
        const baseShare = ids.length
          ? Math.floor(totalCents / ids.length)
          : 0;

        const remainder = ids.length
          ? totalCents % ids.length
          : 0;

        const splits = ids.map((roommateId, index) => ({

          expense_id: expense.id,

          roommate_id: Number(roommateId),

          share_amount:
            (baseShare + (index < remainder ? 1 : 0)) / 100,

          is_settled:
            String(roommateId) === String(parsedPayer)

        }));

        let createdSplits = [];

        if (splits.length) {

          const { data, error } = await client
            .from("expense_splits")
            .insert(splits)
            .select();

          if (error) throw error;

          createdSplits = data || [];

        }

        recordLog(
          true,
          "INSERT expenses + expense_splits",
          `Created expense #${expense.id} with ${createdSplits.length} split rows.`
        );

        return {
          ok: true,
          data: {
            expense,
            splits: createdSplits
          }
        };

      } catch (error) {

        // Compensating cleanup if split insertion fails
        if (createdExpense) {

          const { error: rollbackError } = await client
            .from("expenses")
            .delete()
            .eq("id", createdExpense.id);

          if (rollbackError) {
            recordLog(
              false,
              "ROLLBACK expense",
              rollbackError.message
            );
          }

        }

        return handleError(error, "INSERT expenses + expense_splits");

      }

    },

    // =====================================
    // DELETE EXPENSE
    // =====================================

    async deleteExpense(id) {

      try {

        const { data, error } = await client
          .from("expenses")
          .delete()
          .eq("id", id)
          .select()
          .single();

        if (error) throw error;

        return success(
          data,
          "DELETE expenses",
          `Deleted expense #${id}. Associated splits are handled by CASCADE.`
        );

      } catch (error) {

        return handleError(error, "DELETE expenses");

      }

    },

    // =====================================
    // TOGGLE SETTLEMENT
    // =====================================

    async toggleSplitSettled(splitId, nextSettled) {

      try {

        const { data, error } = await client
          .from("expense_splits")
          .update({
            is_settled: Boolean(nextSettled)
          })
          .eq("id", splitId)
          .select()
          .single();

        if (error) throw error;

        return success(
          data,
          "UPDATE expense_splits",
          `Updated settlement status for split #${splitId}.`
        );

      } catch (error) {

        return handleError(error, "UPDATE expense_splits");

      }

    },

    // =====================================
    // DATABASE INSPECTOR
    // =====================================

    async getInspectorSnapshot() {

      let tables = [];

      try {

        const data = await fetchAllTables();

        tables = [

          {
            name: "roommates",

            columns: [
              { key: "id", badge: "PK" },
              { key: "name" },
              { key: "email" },
              { key: "room_label" }
            ],

            rows: data.roommates
          },

          {
            name: "expenses",

            columns: [
              { key: "id", badge: "PK" },
              { key: "paid_by", badge: "FK" },
              { key: "description" },
              { key: "category" },
              { key: "amount" },
              { key: "expense_date" }
            ],

            rows: data.expenses
          },

          {
            name: "expense_splits",

            columns: [
              { key: "id", badge: "PK" },
              { key: "expense_id", badge: "FK" },
              { key: "roommate_id", badge: "FK" },
              { key: "share_amount" },
              { key: "is_settled" }
            ],

            rows: data.expense_splits
          }

        ];

      } catch (error) {

        recordLog(false, "INSPECTOR", error.message);

      }

      return {

        mode,

        statusMessage,

        lastLog,

        syncedAt: new Date().toLocaleTimeString(),

        tables

      };

    }

  };

})();
