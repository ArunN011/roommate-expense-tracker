(function () {
  let state = { roommates: [], expenses: [], expense_splits: [] };
  let inspectorOpen = false;

  const els = {
    statusPill: document.getElementById("status-pill"),
    alertBanner: document.getElementById("alert-banner"),
    alertText: document.getElementById("alert-text"),
    dismissAlertBtn: document.getElementById("dismiss-alert-btn"),
    roommateCount: document.getElementById("roommate-count"),
    expenseCount: document.getElementById("expense-count"),
    roommatesList: document.getElementById("roommates-list"),
    expensesList: document.getElementById("expenses-list"),
    roommateForm: document.getElementById("roommate-form"),
    expenseForm: document.getElementById("expense-form"),
    payerSelect: document.getElementById("exp-payer"),
    splitCheckboxes: document.getElementById("split-checkboxes"),
    toggleInspectorBtn: document.getElementById("toggle-inspector-btn"),
    inspectorSection: document.getElementById("inspector-section"),
    inspectorMeta: document.getElementById("inspector-meta"),
    inspectorLog: document.getElementById("inspector-log"),
    inspectorTables: document.getElementById("inspector-tables"),
    refreshInspectorBtn: document.getElementById("refresh-inspector-btn"),
    closeInspectorBtn: document.getElementById("close-inspector-btn")
  };

  function esc(val) {
    if (val === null || val === undefined || val === "") return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function money(n) {
    const num = Number(n);
    if (Number.isNaN(num)) return "$0.00";
    return `$${num.toFixed(2)}`;
  }

  function showAlert(kind, text) {
    els.alertBanner.className = `banner ${kind}`;
    els.alertText.textContent = text;
  }

  function hideAlert() {
    els.alertBanner.className = "banner hidden";
  }

  function formatError(err) {
    if (!err) return "Database operation failed.";
    const code = err.code ? `[${err.code}] ` : "";
    const details = err.details ? ` (${err.details})` : "";
    return `${code}${err.message || "Unknown error"}${details}`;
  }

  function updateStatusPill() {
    const status = window.AppDB.getStatus();
    els.statusPill.className = `status-pill ${status.mode}`;
    if (status.mode === "supabase") {
      els.statusPill.textContent = "Live Supabase";
    } else if (status.mode === "offline") {
      els.statusPill.textContent = "Supabase Unreachable";
    } else {
      els.statusPill.textContent = "In-Memory Mock (resets on refresh)";
    }
  }

  function computeNetBalances() {
    const net = new Map(state.roommates.map((r) => [String(r.id), 0]));
    const expenseById = new Map(state.expenses.map((e) => [String(e.id), e]));

    for (const sp of state.expense_splits) {
      if (sp.is_settled) continue;
      const exp = expenseById.get(String(sp.expense_id));
      if (!exp) continue;
      const share = Number(sp.share_amount) || 0;
      const payerKey = String(exp.paid_by);
      const debtorKey = String(sp.roommate_id);
      if (payerKey === debtorKey) continue;
      if (net.has(payerKey)) net.set(payerKey, net.get(payerKey) + share);
      if (net.has(debtorKey)) net.set(debtorKey, net.get(debtorKey) - share);
    }
    return net;
  }

  function renderFormControls() {
    const prevPayer = els.payerSelect.value;
    els.payerSelect.innerHTML =
      `<option value="">-- Select payer --</option>` +
      state.roommates.map((r) => `<option value="${esc(r.id)}">${esc(r.name)} (#${esc(r.id)})</option>`).join("");
    if (state.roommates.some((r) => String(r.id) === String(prevPayer))) {
      els.payerSelect.value = prevPayer;
    }

    els.splitCheckboxes.innerHTML = state.roommates
      .map(
        (r) => `
        <label class="split-check-pill">
          <input type="checkbox" name="split_roommates" value="${esc(r.id)}" checked />
          <span>${esc(r.name || "(unnamed)")}</span>
        </label>`
      )
      .join("");
  }

  function renderRoommates() {
    els.roommateCount.textContent = state.roommates.length;
    if (!state.roommates.length) {
      els.roommatesList.innerHTML = `<div class="empty-state">No roommates yet. Add one below.</div>`;
      return;
    }

    const net = computeNetBalances();
    els.roommatesList.innerHTML = state.roommates
      .map((rm) => {
        const val = net.get(String(rm.id)) || 0;
        let cls = "even";
        let label = "Settled up";
        if (val > 0.005) {
          cls = "owed";
          label = `Owed ${money(val)}`;
        } else if (val < -0.005) {
          cls = "owes";
          label = `Owes ${money(Math.abs(val))}`;
        }

        return `
          <div class="roommate-item">
            <div class="roommate-top">
              <div>
                <div class="roommate-name">${esc(rm.name || "(unnamed)")}</div>
                <div class="meta">ID #${esc(rm.id)} · ${esc(rm.room_label || "No room")}</div>
                <div class="meta">${esc(rm.email || "No email")}</div>
              </div>
              <span class="balance ${cls}">${label}</span>
            </div>
            <div class="actions">
              <button type="button" class="small" data-action="rename-roommate" data-id="${esc(rm.id)}">Rename</button>
              <button type="button" class="small danger" data-action="delete-roommate" data-id="${esc(rm.id)}">Delete</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderExpenses() {
    els.expenseCount.textContent = state.expenses.length;
    if (!state.expenses.length) {
      els.expensesList.innerHTML = `<div class="empty-state">No expenses logged yet.</div>`;
      return;
    }

    const rmById = new Map(state.roommates.map((r) => [String(r.id), r]));

    els.expensesList.innerHTML = state.expenses
      .map((exp) => {
        const payer = rmById.get(String(exp.paid_by));
        const payerTag = payer
          ? `<span class="payer-tag">Paid by ${esc(payer.name)} (paid_by: ${esc(exp.paid_by)})</span>`
          : `<span class="payer-tag orphan">Missing Payer (paid_by: ${esc(exp.paid_by ?? "null")})</span>`;

        const splits = state.expense_splits.filter((s) => String(s.expense_id) === String(exp.id));
        const splitsHtml = splits.length
          ? splits
              .map((sp) => {
                const person = rmById.get(String(sp.roommate_id));
                const personName = person ? person.name : `Missing #${sp.roommate_id}`;
                const chipCls = !person ? "orphan" : sp.is_settled ? "settled" : "";
                return `
                  <span class="split-chip ${chipCls}">
                    <span>${esc(personName)}: ${money(sp.share_amount)}</span>
                    <button
                      type="button"
                      class="small"
                      data-action="toggle-split"
                      data-id="${esc(sp.id)}"
                      data-next="${sp.is_settled ? "false" : "true"}"
                    >${sp.is_settled ? "Paid ✓" : "Mark Paid"}</button>
                  </span>
                `;
              })
              .join("")
          : `<span class="meta">No split rows recorded.</span>`;

        return `
          <article class="expense-card">
            <div class="expense-top">
              <div>
                ${payerTag}
                <h3 class="expense-title">${esc(exp.description || "(no description)")}</h3>
                <div class="meta">
                  Expense #${esc(exp.id)} · ${esc(exp.category || "Uncategorized")} · ${esc(exp.expense_date || "No date")}
                </div>
              </div>
              <div style="text-align:right;">
                <div class="amount-tag">${exp.amount === null || exp.amount === undefined ? "—" : money(exp.amount)}</div>
                <button type="button" class="small danger" style="margin-top:6px;" data-action="delete-expense" data-id="${esc(exp.id)}">Delete</button>
              </div>
            </div>
            <div class="splits-list">${splitsHtml}</div>
          </article>
        `;
      })
      .join("");
  }

  async function renderInspector() {
    if (!inspectorOpen) return;
    const snap = await window.AppDB.getInspectorSnapshot();
    const modeLabel =
      snap.mode === "supabase"
        ? "Live PostgreSQL via Supabase"
        : snap.mode === "offline"
        ? "Supabase unreachable (check if Free plan project is paused)"
        : "Browser memory (starter mock arrays)";
    els.inspectorMeta.textContent = `${modeLabel} · Last refreshed ${snap.syncedAt}`;

    const log = snap.lastLog || {};
    els.inspectorLog.className = `inspector-log ${log.ok === false ? "err" : ""}`;
    els.inspectorLog.textContent = `${log.at ? `[${log.at}] ` : ""}${log.action || "INFO"}: ${log.message || "Ready"}`;

    els.inspectorTables.innerHTML = (snap.tables || [])
      .map((tbl) => {
        const headers = tbl.columns
          .map((col) => {
            const badge = col.badge
              ? `<span class="key-badge ${col.badge.toLowerCase()}">${esc(col.badge)}</span>`
              : "";
            return `<th>${esc(col.key)}${badge}</th>`;
          })
          .join("");

        const rowsHtml = tbl.rows.length
          ? tbl.rows
              .map(
                (row) =>
                  `<tr>${tbl.columns
                    .map((col) => {
                      const cls = col.badge === "PK" ? "pk-cell" : col.badge === "FK" ? "fk-cell" : "";
                      const raw = row[col.key];
                      const display = raw === null || raw === undefined ? "NULL" : String(raw);
                      return `<td class="${cls}">${esc(display)}</td>`;
                    })
                    .join("")}</tr>`
              )
              .join("")
          : `<tr><td colspan="${tbl.columns.length}" style="color:#94a3b8;">(0 rows)</td></tr>`;

        return `
          <div class="db-table-wrap">
            <div class="db-table-title">
              <span>table: ${esc(tbl.name)}</span>
              <span>${tbl.rows.length} row${tbl.rows.length === 1 ? "" : "s"}</span>
            </div>
            <table class="db-table">
              <thead><tr>${headers}</tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
      })
      .join("");
  }

  async function refreshAll() {
    updateStatusPill();
    const res = await window.AppDB.getAll();
    if (!res.ok) {
      showAlert("error", formatError(res.error));
    } else {
      state = res.data;
    }
    renderFormControls();
    renderRoommates();
    renderExpenses();
    await renderInspector();
  }

  els.roommateForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(els.roommateForm);
    const res = await window.AppDB.createRoommate({
      name: fd.get("name"),
      email: fd.get("email"),
      room_label: fd.get("room_label")
    });
    if (!res.ok) {
      showAlert("error", `Could not add roommate: ${formatError(res.error)}`);
    } else {
      els.roommateForm.reset();
      showAlert("success", `Added roommate "${res.data.name || "(unnamed)"}".`);
    }
    await refreshAll();
  });

  els.expenseForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(els.expenseForm);
    const splitIds = fd.getAll("split_roommates");
    const res = await window.AppDB.createExpense({
      paid_by: fd.get("paid_by"),
      description: fd.get("description"),
      category: fd.get("category"),
      amount: fd.get("amount"),
      expense_date: fd.get("expense_date"),
      split_roommate_ids: splitIds
    });
    if (!res.ok) {
      showAlert("error", `Could not log expense: ${formatError(res.error)}`);
    } else {
      els.expenseForm.reset();
      showAlert("success", `Logged expense "${res.data.expense.description || "(no description)"}".`);
    }
    await refreshAll();
  });

  els.roommatesList.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "rename-roommate") {
      const rm = state.roommates.find((r) => String(r.id) === String(id));
      const next = window.prompt("New roommate name:", rm ? rm.name : "");
      if (next === null) return;
      const res = await window.AppDB.renameRoommate(id, next);
      if (!res.ok) {
        showAlert("error", `Rename failed: ${formatError(res.error)}`);
      } else {
        showAlert("success", `Renamed roommate #${id} to "${next}". Check expenses and splits.`);
      }
      await refreshAll();
    } else if (action === "delete-roommate") {
      const res = await window.AppDB.deleteRoommate(id);
      if (!res.ok) {
        showAlert("error", `Delete blocked by database: ${formatError(res.error)}`);
      } else {
        showAlert("info", `Deleted roommate #${id}. Open the DB Inspector to see what happened to linked expenses and splits.`);
      }
      await refreshAll();
    }
  });

  els.expensesList.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "delete-expense") {
      const res = await window.AppDB.deleteExpense(id);
      if (!res.ok) {
        showAlert("error", `Delete blocked by database: ${formatError(res.error)}`);
      } else {
        showAlert("info", `Deleted expense #${id}. Open the DB Inspector to see what happened to its split rows.`);
      }
      await refreshAll();
    } else if (action === "toggle-split") {
      const nextSettled = btn.dataset.next === "true";
      const res = await window.AppDB.toggleSplitSettled(id, nextSettled);
      if (!res.ok) {
        showAlert("error", `Could not update split: ${formatError(res.error)}`);
      }
      await refreshAll();
    }
  });

  function setInspectorOpen(open) {
    inspectorOpen = open;
    els.inspectorSection.classList.toggle("hidden", !open);
    els.toggleInspectorBtn.textContent = open ? "Hide Database" : "Inspect Database";
    if (open) {
      renderInspector();
      els.inspectorSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  els.toggleInspectorBtn.addEventListener("click", () => setInspectorOpen(!inspectorOpen));
  els.closeInspectorBtn.addEventListener("click", () => setInspectorOpen(false));
  els.refreshInspectorBtn.addEventListener("click", () => refreshAll());
  els.dismissAlertBtn.addEventListener("click", hideAlert);

  (async function boot() {
    const initRes = await window.AppDB.init();
    if (initRes.mode === "offline") {
      showAlert("error", initRes.message);
    } else if (initRes.mode === "mock") {
      showAlert("info", initRes.message);
    }
    await refreshAll();
  })();
})();
