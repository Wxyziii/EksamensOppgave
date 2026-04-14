const STATUS_LABELS = {
  open: "Åpen",
  in_progress: "Under arbeid",
  resolved: "Løst"
};

const PRIORITY_LABELS = {
  low: "Lav",
  medium: "Middels",
  high: "Høy"
};

const ACTIVITY_LABELS = {
  ticket_created: "Sak opprettet",
  ticket_claimed: "Sak tildelt",
  status_changed: "Status endret",
  priority_changed: "Prioritet endret",
  comment_added: "Kommentar lagt til"
};

const ROLE_LABELS = {
  admin: "administrator",
  user: "bruker"
};

function showMessage(element, text, type) {
  if (!element) return;
  element.textContent = text;
  element.className = `message ${type} show`;
}

function hideMessage(element) {
  if (!element) return;
  element.textContent = "";
  element.className = "message";
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function getCurrentUser() {
  const { response, data } = await apiFetch("/me");
  if (!response.ok || !data.success) return null;
  return data.user;
}

function formatDate(dateValue) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return dateValue;
  return date.toLocaleString("nb-NO");
}

function translateCodeToLabel(value) {
  const normalizedValue = String(value || "").trim().toLowerCase();
  if (STATUS_LABELS[normalizedValue]) return STATUS_LABELS[normalizedValue];
  if (PRIORITY_LABELS[normalizedValue]) return PRIORITY_LABELS[normalizedValue];
  return value;
}

function localizeActivityDetails(entry) {
  const detailText = String(entry.details || "").trim();
  if (!detailText) return "Ingen detaljer oppgitt.";

  if (entry.action === "status_changed" || entry.action === "priority_changed") {
    const parts = detailText.split("->").map((part) => part.trim());
    if (parts.length === 2) {
      return `${translateCodeToLabel(parts[0])} -> ${translateCodeToLabel(parts[1])}`;
    }
  }

  if (/^Ticket created with priority /i.test(detailText)) {
    const value = detailText.replace(/^Ticket created with priority /i, "").replace(/\.$/, "").trim();
    return `Sak opprettet med prioritet ${translateCodeToLabel(value)}.`;
  }
  if (/^Ticket claimed by support\.?$/i.test(detailText)) return "Sak tildelt av support.";
  if (/^Added a new comment\.?$/i.test(detailText)) return "La til en ny kommentar.";
  return detailText;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function createBadge(value, type) {
  const span = document.createElement("span");
  if (type === "status") {
    const statusColors = {
      open: "bg-red-500/10 text-red-400 border border-red-500/20",
      in_progress: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
      resolved: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
    };
    span.className = `status-badge status-${value} inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusColors[value] || ""}`;
    span.textContent = STATUS_LABELS[value] || value;
  } else {
    const priorityColors = {
      high: "bg-surface-variant text-red-400 border border-outline-variant/30",
      medium: "bg-surface-variant text-amber-400 border border-outline-variant/30",
      low: "bg-surface-variant text-emerald-400 border border-outline-variant/30"
    };
    span.className = `priority-badge priority-${value} inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${priorityColors[value] || ""}`;
    span.textContent = PRIORITY_LABELS[value] || value;
  }
  return span;
}

function renderSummaryCards(summary, currentUser) {
  const grid = document.querySelector("#statsGrid");
  if (!grid) return;

  const cards =
    currentUser.role === "admin"
      ? [
          {
            label: "Åpne saker",
            value: summary.open_tickets || 0,
            icon: "inbox",
            accent: "bg-blue-500",
            iconWrap: "bg-blue-500/10",
            iconColor: "text-blue-400"
          },
          {
            label: "Ikke tildelt",
            value: summary.unassigned_tickets || 0,
            icon: "pending_actions",
            accent: "bg-amber-500",
            iconWrap: "bg-amber-500/10",
            iconColor: "text-amber-400"
          },
          {
            label: "Tildelt meg",
            value: summary.claimed_by_me || 0,
            icon: "person",
            accent: "bg-cyan-500",
            iconWrap: "bg-cyan-500/10",
            iconColor: "text-cyan-400"
          },
          {
            label: "Løst i dag",
            value: summary.resolved_today || 0,
            icon: "check_circle",
            accent: "bg-emerald-500",
            iconWrap: "bg-emerald-500/10",
            iconColor: "text-emerald-400"
          }
        ]
      : [
          {
            label: "Mine åpne",
            value: summary.my_open || 0,
            icon: "inbox",
            accent: "bg-blue-500",
            iconWrap: "bg-blue-500/10",
            iconColor: "text-blue-400"
          },
          {
            label: "Mine under arbeid",
            value: summary.my_in_progress || 0,
            icon: "hourglass_top",
            accent: "bg-amber-500",
            iconWrap: "bg-amber-500/10",
            iconColor: "text-amber-400"
          },
          {
            label: "Mine løste",
            value: summary.my_resolved || 0,
            icon: "check_circle",
            accent: "bg-emerald-500",
            iconWrap: "bg-emerald-500/10",
            iconColor: "text-emerald-400"
          },
          {
            label: "Mine totalt",
            value: summary.my_total || 0,
            icon: "confirmation_number",
            accent: "bg-purple-500",
            iconWrap: "bg-purple-500/10",
            iconColor: "text-purple-400"
          }
        ];

  grid.innerHTML = "";
  cards.forEach((card) => {
    const box = document.createElement("article");
    box.className =
      "stats-card p-6 rounded-2xl border border-outline-variant/30 relative overflow-hidden group";
    box.innerHTML = `
      <div class="absolute top-0 left-0 w-1 h-full ${card.accent}"></div>
      <div class="flex justify-between items-start mb-4">
        <div class="w-10 h-10 rounded-xl ${card.iconWrap} flex items-center justify-center">
          <span class="material-symbols-outlined ${card.iconColor}">${card.icon}</span>
        </div>
      </div>
      <div class="text-3xl font-bold text-white tracking-tight">${card.value}</div>
      <div class="text-xs font-semibold text-on-surface-variant mt-1 uppercase tracking-wider">${card.label}</div>
    `;
    grid.appendChild(box);
  });
}

function createTicketItem(ticket, currentUser) {
  const row = document.createElement("tr");
  row.className = "hover:bg-white/[0.02] transition-colors group";

  const priorityAccent = {
    high: "bg-red-500",
    medium: "bg-amber-500",
    low: "bg-blue-500"
  };
  const statusBadge = createBadge(ticket.status, "status").outerHTML;
  const priorityBadge = createBadge(ticket.priority, "priority").outerHTML;
  const subject = escapeHtml(ticket.subject || `Sak #${ticket.id}`);
  const shortMessage = escapeHtml(ticket.message?.slice(0, 80) || "");
  const customer = escapeHtml(ticket.owner_username || "Ukjent");
  const updated = escapeHtml(formatDate(ticket.updated_at || ticket.created_at));
  const detailsLink = `<a href="/ticket/${ticket.id}" class="inline-flex items-center gap-1 bg-surface-variant border border-outline-variant/50 text-on-surface px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-surface-container-highest transition-all">Åpne</a>`;
  const claimButton =
    currentUser.role === "admin" && !ticket.claimed_by_username
      ? `<button type="button" data-claim-id="${ticket.id}" class="bg-white text-black px-4 py-1.5 rounded-lg text-xs font-bold hover:bg-zinc-200 transition-all">Tildel</button>`
      : "";

  row.innerHTML = `
    <td class="px-6 py-4">
      <div class="flex items-center gap-4">
        <div class="w-1 h-10 ${priorityAccent[ticket.priority] || "bg-blue-500"} rounded-full"></div>
        <div>
          <div class="font-bold text-on-surface text-sm group-hover:text-white transition-colors">${subject}</div>
          <div class="text-xs text-on-surface-variant mt-0.5 font-medium">#TK-${ticket.id} • ${updated}</div>
          <div class="text-[11px] text-on-surface-variant mt-0.5">${shortMessage}</div>
        </div>
      </div>
    </td>
    <td class="px-6 py-4">${statusBadge}</td>
    <td class="px-6 py-4">${priorityBadge}</td>
    <td class="px-6 py-4">
      <span class="text-sm font-semibold text-on-surface">${customer}</span>
      <div class="text-[11px] text-on-surface-variant mt-1">${escapeHtml(ticket.claimed_by_username ? `Tildelt: ${ticket.claimed_by_username}` : "Tildelt: Ikke tildelt")}</div>
    </td>
    <td class="px-6 py-4 text-right">
      <div class="inline-flex items-center gap-2">
        ${detailsLink}
        ${claimButton}
      </div>
    </td>
  `;

  return row;
}

function buildTicketQuery(currentUser) {
  const params = new URLSearchParams();
  const search = document.querySelector("#searchInput")?.value.trim() || "";
  const queue = document.querySelector("#queueFilter")?.value || "all";
  const status = document.querySelector("#statusFilter")?.value || "";
  const priority = document.querySelector("#priorityFilter")?.value || "";

  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (priority) params.set("priority", priority);
  if (currentUser.role === "admin" && queue && queue !== "all") params.set("queue", queue);
  return params.toString();
}

async function loadSummary(currentUser) {
  const { response, data } = await apiFetch("/tickets/summary");
  if (!response.ok || !data.success) return;
  renderSummaryCards(data.summary, currentUser);
}

async function loadTickets(currentUser) {
  const list = document.querySelector("#ticketsList");
  if (!list) return;

  list.innerHTML =
    '<tr><td colspan="5" class="px-6 py-6 text-center text-on-surface-variant text-sm">Laster sakskø...</td></tr>';
  const query = buildTicketQuery(currentUser);
  const url = query ? `/tickets?${query}` : "/tickets";
  const { response, data } = await apiFetch(url);

  if (!response.ok || !data.success) {
    list.innerHTML =
      '<tr><td colspan="5" class="px-6 py-6 text-center text-red-400 text-sm">Kunne ikke laste saker.</td></tr>';
    return;
  }
  if (!data.tickets.length) {
    list.innerHTML =
      '<tr><td colspan="5" class="px-6 py-8 text-center text-on-surface-variant text-sm">Ingen saker samsvarer med gjeldende filtre.</td></tr>';
    return;
  }

  list.innerHTML = "";
  data.tickets.forEach((ticket) => list.appendChild(createTicketItem(ticket, currentUser)));
}

async function claimTicket(ticketId) {
  const { response, data } = await apiFetch(`/tickets/${ticketId}/claim`, { method: "POST" });
  if (!response.ok || !data.success) throw new Error(data.error || "Kunne ikke tildele sak.");
}

async function handleTicketSubmit(event, currentUser) {
  event.preventDefault();
  const form = event.currentTarget;
  const messageBox = form.querySelector("#formMessage");
  const button = form.querySelector("#submitBtn");

  const subject = form.querySelector("#subject").value.trim();
  const priority = form.querySelector("#priority").value;
  const message = form.querySelector("#message").value.trim();

  if (!subject || !message) {
    showMessage(messageBox, "Emne og melding er påkrevd.", "error");
    return;
  }

  button.disabled = true;
  button.textContent = "Sender inn...";
  try {
    const { response, data } = await apiFetch("/submit-ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject, priority, message })
    });
    if (!response.ok || !data.success) throw new Error(data.error || "Kunne ikke sende inn sak.");

    form.reset();
    form.querySelector("#priority").value = "medium";
    showMessage(messageBox, "Sak sendt inn.", "success");
    await Promise.all([loadSummary(currentUser), loadTickets(currentUser)]);
  } catch (error) {
    showMessage(messageBox, error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Send inn sak";
  }
}

function setupFilterHandlers(currentUser) {
  let searchTimeout;
  const searchInput = document.querySelector("#searchInput");
  const controls = ["#queueFilter", "#statusFilter", "#priorityFilter"];
  controls.forEach((selector) => {
    const element = document.querySelector(selector);
    if (element) {
      element.addEventListener("change", () => {
        loadTickets(currentUser);
      });
    }
  });

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => loadTickets(currentUser), 250);
    });
  }

  const resetBtn = document.querySelector("#resetFiltersBtn");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (searchInput) searchInput.value = "";
      const queue = document.querySelector("#queueFilter");
      const status = document.querySelector("#statusFilter");
      const priority = document.querySelector("#priorityFilter");
      if (queue) queue.value = "all";
      if (status) status.value = "";
      if (priority) priority.value = "";
      loadTickets(currentUser);
    });
  }
}

async function initLoginPage() {
  const loginForm = document.querySelector("#loginForm");
  if (!loginForm) return;

  const existingUser = await getCurrentUser();
  if (existingUser) {
    window.location.href = "/dashboard.html";
    return;
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const messageBox = document.querySelector("#loginMessage");
    const button = document.querySelector("#loginBtn");
    const username = document.querySelector("#username").value.trim();
    const password = document.querySelector("#password").value;

    if (!username || !password) {
      showMessage(messageBox, "Brukernavn og passord er påkrevd.", "error");
      return;
    }

    button.disabled = true;
    button.textContent = "Logger inn...";
    try {
      const { response, data } = await apiFetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });
      if (!response.ok || !data.success) throw new Error(data.error || "Innlogging mislyktes.");
      window.location.href = "/dashboard.html";
    } catch (error) {
      showMessage(messageBox, error.message, "error");
    } finally {
      button.disabled = false;
      button.textContent = "Logg inn";
    }
  });
}

async function initDashboardPage() {
  const ticketsList = document.querySelector("#ticketsList");
  if (!ticketsList) return;

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    window.location.href = "/index.html";
    return;
  }

  const userInfo = document.querySelector("#userInfo");
  const roleBadge = document.querySelector("#roleBadge");
  const subtitle = document.querySelector("#dashboardSubtitle");
  const submitCard = document.querySelector("#submitCard");
  const queueFilter = document.querySelector("#queueFilter");
  const ticketsMessage = document.querySelector("#ticketsMessage");
  const toggleCreateBtn = document.querySelector("#toggleCreateBtn");

  if (userInfo) userInfo.textContent = `Innlogget: ${currentUser.username}`;
  if (roleBadge) {
    roleBadge.textContent = currentUser.role === "admin" ? "Administrator / IT-støtte" : "Bruker";
    roleBadge.classList.add(currentUser.role === "admin" ? "role-admin" : "role-user");
  }

  if (currentUser.role === "admin") {
    if (subtitle) subtitle.textContent = "Alle køer, tildelinger og arbeidsflytoperasjoner.";
    if (submitCard) submitCard.classList.add("hidden");
  } else {
    if (subtitle) subtitle.textContent = "Din personlige supportkø og sakshistorikk.";
    if (queueFilter && queueFilter.parentElement) {
      queueFilter.parentElement.removeChild(queueFilter);
    }
  }

  if (toggleCreateBtn) {
    toggleCreateBtn.addEventListener("click", () => {
      submitCard.classList.toggle("hidden");
    });
  }

  const ticketForm = document.querySelector("#ticketForm");
  if (ticketForm) {
    ticketForm.addEventListener("submit", (event) => handleTicketSubmit(event, currentUser));
  }

  document.querySelector("#logoutBtn").addEventListener("click", async () => {
    await apiFetch("/logout", { method: "POST" });
    window.location.href = "/index.html";
  });

  document.querySelector("#refreshBtn").addEventListener("click", async () => {
    hideMessage(ticketsMessage);
    await Promise.all([loadSummary(currentUser), loadTickets(currentUser)]);
  });

  ticketsList.addEventListener("click", async (event) => {
    const claimButton = event.target.closest("button[data-claim-id]");
    if (!claimButton) return;

    claimButton.disabled = true;
    claimButton.textContent = "Tildeler...";
    try {
      await claimTicket(claimButton.dataset.claimId);
      showMessage(ticketsMessage, "Sak tildelt.", "success");
      await Promise.all([loadSummary(currentUser), loadTickets(currentUser)]);
    } catch (error) {
      showMessage(ticketsMessage, error.message, "error");
    } finally {
      claimButton.disabled = false;
      claimButton.textContent = "Tildel";
    }
  });

  setupFilterHandlers(currentUser);
  await Promise.all([loadSummary(currentUser), loadTickets(currentUser)]);
}

async function initTicketsListPage() {
  const list = document.querySelector("#myTicketsList");
  if (!list) return;

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    window.location.href = "/index.html";
    return;
  }

  const userInfo = document.querySelector("#ticketsUserInfo");
  const title = document.querySelector("#myTicketsTitle");
  const subtitle = document.querySelector("#myTicketsSubtitle");
  const sectionTitle = document.querySelector("#myTicketsSectionTitle");
  if (userInfo) {
    userInfo.textContent = `Innlogget: ${currentUser.username}`;
  }

  const isAdmin = currentUser.role === "admin";
  if (isAdmin) {
    if (title) title.textContent = "Mine tildelte saker";
    if (subtitle) {
      subtitle.textContent =
        "Alle saker som for øyeblikket er tildelt deg. Klikk på en sak for å åpne fullstendige detaljer.";
    }
    if (sectionTitle) sectionTitle.textContent = "Tildelt meg";
  } else {
    if (title) title.textContent = "Mine saker";
    if (subtitle) {
      subtitle.textContent =
        "Alle saker du har sendt inn med gjeldende status. Klikk på en sak for å åpne fullstendige detaljer.";
    }
    if (sectionTitle) sectionTitle.textContent = "Innsendte saker";
  }

  const statusColors = {
    open: "bg-red-500/10 text-red-400 border border-red-500/20",
    in_progress: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
    resolved: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
  };
  const priorityColors = {
    high: "bg-surface-variant text-red-400 border border-outline-variant/30",
    medium: "bg-surface-variant text-amber-400 border border-outline-variant/30",
    low: "bg-surface-variant text-emerald-400 border border-outline-variant/30"
  };

  const loadMyTickets = async () => {
    list.innerHTML =
      '<tr><td colspan="5" class="px-6 py-6 text-center text-on-surface-variant text-sm">Laster saker...</td></tr>';

    const url = isAdmin ? "/tickets?queue=mine" : "/tickets";
    const { response, data } = await apiFetch(url);
    if (!response.ok || !data.success) {
      list.innerHTML =
        '<tr><td colspan="5" class="px-6 py-6 text-center text-red-400 text-sm">Kunne ikke laste saker.</td></tr>';
      return;
    }

    const ownTickets = isAdmin
      ? data.tickets
      : data.tickets.filter((ticket) => ticket.owner_username === currentUser.username);

    if (!ownTickets.length) {
      list.innerHTML =
        `<tr><td colspan="5" class="px-6 py-8 text-center text-on-surface-variant text-sm">${
          isAdmin ? "Ingen saker er tildelt deg akkurat nå." : "Ingen innsendte saker ennå."
        }</td></tr>`;
      return;
    }

    list.innerHTML = "";
    ownTickets.forEach((ticket) => {
      const row = document.createElement("tr");
      row.className = "hover:bg-white/[0.02] transition-colors";
      row.innerHTML = `
        <td class="px-6 py-4">
          <div class="font-bold text-on-surface text-sm">${escapeHtml(ticket.subject || `Sak #${ticket.id}`)}</div>
          <div class="text-xs text-on-surface-variant mt-0.5">#TK-${ticket.id}</div>
        </td>
        <td class="px-6 py-4">
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
            statusColors[ticket.status] || ""
          }">${escapeHtml(STATUS_LABELS[ticket.status] || ticket.status)}</span>
        </td>
        <td class="px-6 py-4">
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
            priorityColors[ticket.priority] || ""
          }">${escapeHtml(PRIORITY_LABELS[ticket.priority] || ticket.priority)}</span>
        </td>
        <td class="px-6 py-4 text-sm text-on-surface-variant">${escapeHtml(formatDate(ticket.created_at))}</td>
        <td class="px-6 py-4 text-right">
          <a href="/ticket/${ticket.id}" class="inline-flex items-center gap-1 bg-surface-variant border border-outline-variant/50 text-on-surface px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-surface-container-high transition-all">Åpne</a>
        </td>
      `;
      list.appendChild(row);
    });
  };

  const refreshButton = document.querySelector("#myTicketsRefreshBtn");
  if (refreshButton) {
    refreshButton.addEventListener("click", loadMyTickets);
  }

  const logoutButton = document.querySelector("#ticketsLogoutBtn");
  if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
      await apiFetch("/logout", { method: "POST" });
      window.location.href = "/index.html";
    });
  }

  await loadMyTickets();
}

function localDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function durationFromHours(hours) {
  if (!Number.isFinite(hours) || hours <= 0) return "0 t 0 min";
  const wholeHours = Math.floor(hours);
  const minutes = Math.round((hours - wholeHours) * 60);
  return `${wholeHours} t ${minutes} min`;
}

function parseDateSafe(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function initAnalyticsPage() {
  const root = document.querySelector("#analyticsRoot");
  if (!root) return;

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    window.location.href = "/index.html";
    return;
  }

  const userInfo = document.querySelector("#analyticsUserInfo");
  const logoutButton = document.querySelector("#analyticsLogoutBtn");
  const refreshButton = document.querySelector("#analyticsRefreshBtn");
  const messageBox = document.querySelector("#analyticsMessage");

  if (userInfo) userInfo.textContent = `Innlogget: ${currentUser.username}`;

  const setMessage = (text, type) => {
    if (!messageBox) return;
    messageBox.textContent = text;
    messageBox.className = `text-sm font-semibold rounded-lg px-4 py-3 mb-6 border ${
      type === "error"
        ? "bg-red-500/10 text-red-300 border-red-500/30"
        : "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
    }`;
  };

  const clearMessage = () => {
    if (!messageBox) return;
    messageBox.textContent = "";
    messageBox.className = "hidden text-sm font-semibold rounded-lg px-4 py-3 mb-6";
  };

  const renderAlerts = (tickets, stats) => {
    const alertsHost = document.querySelector("#analyticsAlerts");
    if (!alertsHost) return;

    const alerts = [];
    const highRatio = stats.total > 0 ? stats.high / stats.total : 0;

    if (stats.open > stats.resolved) {
      alerts.push({
        color: "bg-red-400",
        ring: "ring-red-400/10",
        title: "Åpen kø er større enn den løste køen",
        detail: `${stats.open} saker er fortsatt åpne. Vurder å tildele flere ressurser til aktiv kø.`
      });
    }
    if (highRatio >= 0.35) {
      alerts.push({
        color: "bg-orange-400",
        ring: "ring-orange-400/10",
        title: "Høyprioritetsvolumet er forhøyet",
        detail: `${Math.round(highRatio * 100)}% av sakene har høy prioritet. Vurder prioriteringsrutinene.`
      });
    }
    if (stats.avgResolutionHours > 24) {
      alerts.push({
        color: "bg-amber-400",
        ring: "ring-amber-400/10",
        title: "Gjennomsnittlig løsningstid er høy",
        detail: `Nåværende gjennomsnittlig løsningstid er ${durationFromHours(stats.avgResolutionHours)}.`
      });
    }
    if (stats.total > 0 && stats.resolvedRate >= 60) {
      alerts.push({
        color: "bg-green-400",
        ring: "ring-green-400/10",
        title: "Løsningsgraden er god",
        detail: `${stats.resolvedRate.toFixed(0)}% av sakene er løst. Hold denne trenden stabil.`
      });
    }

    if (!alerts.length) {
      alerts.push({
        color: "bg-primary",
        ring: "ring-primary/10",
        title: "Ingen kritiske varsler akkurat nå",
        detail: "Nåværende saksflyt ser stabil ut."
      });
    }

    alertsHost.innerHTML = "";
    alerts.forEach((alert) => {
      const row = document.createElement("div");
      row.className = "flex gap-4 items-start group";
      row.innerHTML = `
        <div class="mt-1 w-2.5 h-2.5 rounded-full ${alert.color} ring-4 ${alert.ring}"></div>
        <div class="flex-1">
          <div class="text-sm font-bold text-on-surface group-hover:text-primary transition-colors">${escapeHtml(alert.title)}</div>
          <div class="text-xs text-on-surface-variant mt-1 leading-relaxed">${escapeHtml(alert.detail)}</div>
        </div>
      `;
      alertsHost.appendChild(row);
    });
  };

  const renderAnalytics = (tickets) => {
    const total = tickets.length;
    const open = tickets.filter((ticket) => ticket.status === "open").length;
    const inProgress = tickets.filter((ticket) => ticket.status === "in_progress").length;
    const resolved = tickets.filter((ticket) => ticket.status === "resolved").length;

    const high = tickets.filter((ticket) => ticket.priority === "high").length;
    const medium = tickets.filter((ticket) => ticket.priority === "medium").length;
    const low = tickets.filter((ticket) => ticket.priority === "low").length;

    const resolvedDurations = tickets
      .filter((ticket) => ticket.status === "resolved")
      .map((ticket) => {
        const created = parseDateSafe(ticket.created_at);
        const updated = parseDateSafe(ticket.updated_at || ticket.created_at);
        if (!created || !updated || updated < created) return null;
        return (updated.getTime() - created.getTime()) / (1000 * 60 * 60);
      })
      .filter((value) => value !== null);

    const avgResolutionHours = resolvedDurations.length
      ? resolvedDurations.reduce((sum, value) => sum + value, 0) / resolvedDurations.length
      : 0;
    const resolvedRate = total ? (resolved / total) * 100 : 0;

    const kpiAvg = document.querySelector("#analyticsKpiAvgResolution");
    const kpiTotal = document.querySelector("#analyticsKpiTotalTickets");
    const kpiResolvedRate = document.querySelector("#analyticsKpiResolvedRate");
    const kpiOpen = document.querySelector("#analyticsKpiOpenTickets");
    if (kpiAvg) kpiAvg.textContent = durationFromHours(avgResolutionHours);
    if (kpiTotal) kpiTotal.textContent = String(total);
    if (kpiResolvedRate) kpiResolvedRate.textContent = `${resolvedRate.toFixed(0)}%`;
    if (kpiOpen) kpiOpen.textContent = String(open + inProgress);

    const goalPercent = total ? Math.min(100, Math.round((resolved / total) * 100)) : 0;
    const goalText = document.querySelector("#analyticsGoalText");
    const goalPct = document.querySelector("#analyticsGoalPercent");
    const goalBar = document.querySelector("#analyticsGoalBar");
    if (goalText) goalText.textContent = `${resolved}/${total || 0} løst`;
    if (goalPct) goalPct.textContent = `${goalPercent}%`;
    if (goalBar) goalBar.style.width = `${goalPercent}%`;

    const barsHost = document.querySelector("#analyticsVolumeBars");
    const labelsHost = document.querySelector("#analyticsVolumeLabels");
    if (barsHost && labelsHost) {
      const buckets = [];
      for (let offset = 11; offset >= 0; offset -= 1) {
        const day = new Date();
        day.setHours(0, 0, 0, 0);
        day.setDate(day.getDate() - offset);
        buckets.push({
          key: localDateKey(day),
          label: day.toLocaleDateString(undefined, { month: "short", day: "2-digit" }),
          count: 0
        });
      }

      const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));
      tickets.forEach((ticket) => {
        const created = parseDateSafe(ticket.created_at);
        if (!created) return;
        const key = localDateKey(created);
        const target = bucketMap.get(key);
        if (target) target.count += 1;
      });

      const maxCount = Math.max(1, ...buckets.map((bucket) => bucket.count));
      barsHost.innerHTML = buckets
        .map((bucket) => {
          const height = Math.max(8, Math.round((bucket.count / maxCount) * 100));
          return `<div class="flex-1 bg-primary/20 hover:bg-primary/40 rounded-t transition-all cursor-pointer" style="height:${height}%"></div>`;
        })
        .join("");

      const markers = [0, 4, 8, 11].map((index) => buckets[index].label);
      labelsHost.innerHTML = markers.map((label) => `<span>${escapeHtml(label)}</span>`).join("");
    }

    const priorityTotal = high + medium + low;
    const highPct = priorityTotal ? (high / priorityTotal) * 100 : 0;
    const mediumPct = priorityTotal ? (medium / priorityTotal) * 100 : 0;
    const lowPct = priorityTotal ? (low / priorityTotal) * 100 : 0;

    const donut = document.querySelector("#analyticsPriorityDonut");
    if (donut) {
      if (!priorityTotal) {
        donut.style.background = "conic-gradient(#334155 0 100%)";
      } else {
        const splitOne = highPct;
        const splitTwo = highPct + mediumPct;
        donut.style.background = `conic-gradient(#f87171 0 ${splitOne}%, #fb923c ${splitOne}% ${splitTwo}%, #60a5fa ${splitTwo}% 100%)`;
      }
    }

    const priorityTotalElement = document.querySelector("#analyticsPriorityTotal");
    const highElement = document.querySelector("#analyticsPriorityHigh");
    const mediumElement = document.querySelector("#analyticsPriorityMedium");
    const lowElement = document.querySelector("#analyticsPriorityLow");
    if (priorityTotalElement) priorityTotalElement.textContent = String(priorityTotal);
    if (highElement) highElement.textContent = `${high} (${Math.round(highPct)}%)`;
    if (mediumElement) mediumElement.textContent = `${medium} (${Math.round(mediumPct)}%)`;
    if (lowElement) lowElement.textContent = `${low} (${Math.round(lowPct)}%)`;

    const statusBars = [
      { key: "Åpen", count: open, barId: "analyticsStatusOpenBar", countId: "analyticsStatusOpenCount" },
      {
        key: "Under arbeid",
        count: inProgress,
        barId: "analyticsStatusProgressBar",
        countId: "analyticsStatusProgressCount"
      },
      {
        key: "Løst",
        count: resolved,
        barId: "analyticsStatusResolvedBar",
        countId: "analyticsStatusResolvedCount"
      }
    ];

    statusBars.forEach((item) => {
      const percent = total ? (item.count / total) * 100 : 0;
      const bar = document.querySelector(`#${item.barId}`);
      const count = document.querySelector(`#${item.countId}`);
      if (bar) bar.style.width = `${Math.max(item.count ? 5 : 0, Math.round(percent))}%`;
      if (count) count.textContent = `${item.count} (${Math.round(percent)}%)`;
    });

    renderAlerts(tickets, {
      total,
      open: open + inProgress,
      resolved,
      high,
      avgResolutionHours,
      resolvedRate
    });
  };

  const loadAnalytics = async () => {
    clearMessage();
    const { response, data } = await apiFetch("/tickets");
    if (!response.ok || !data.success) {
      setMessage(data.error || "Kunne ikke laste analysedata.", "error");
      return;
    }
    renderAnalytics(data.tickets || []);
  };

  if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
      await apiFetch("/logout", { method: "POST" });
      window.location.href = "/index.html";
    });
  }

  if (refreshButton) {
    refreshButton.addEventListener("click", loadAnalytics);
  }

  await loadAnalytics();
}

function getTicketIdFromLocation() {
  const fromPath = window.location.pathname.match(/^\/ticket\/(\d+)$/);
  if (fromPath) return Number(fromPath[1]);
  const idFromQuery = Number(new URLSearchParams(window.location.search).get("id"));
  return Number.isInteger(idFromQuery) && idFromQuery > 0 ? idFromQuery : null;
}

function renderComments(comments) {
  const list = document.querySelector("#commentsList");
  list.innerHTML = "";
  if (!comments.length) {
    list.innerHTML =
      '<p class="text-sm text-on-surface-variant bg-surface-container border border-outline-variant rounded-xl px-4 py-3">Ingen kommentarer ennå.</p>';
    return;
  }

  comments.forEach((comment) => {
    const isStaff = comment.role === "admin";
    const item = document.createElement("article");
    item.className = `flex gap-4 ${isStaff ? "flex-row-reverse" : ""}`;

    const avatar = document.createElement("div");
    avatar.className =
      "w-10 h-10 rounded-lg bg-surface-variant border border-outline-variant flex items-center justify-center flex-shrink-0";
    avatar.innerHTML = '<span class="material-symbols-outlined text-on-surface-variant">person</span>';

    const column = document.createElement("div");
    column.className = `flex flex-col gap-2 max-w-[90%] ${isStaff ? "items-end" : ""}`;

    const head = document.createElement("div");
    head.className = `flex items-baseline gap-2 ${isStaff ? "flex-row-reverse" : ""}`;
    const author = document.createElement("span");
    author.className = `font-bold ${isStaff ? "text-primary" : "text-on-surface"}`;
    author.textContent = `${comment.username} (${ROLE_LABELS[comment.role] || comment.role})`;
    const date = document.createElement("span");
    date.className = "text-xs text-on-surface-variant";
    date.textContent = formatDate(comment.created_at);
    head.appendChild(author);
    head.appendChild(date);

    const body = document.createElement("p");
    body.className = `leading-relaxed whitespace-pre-wrap p-5 rounded-2xl border ${
      isStaff
        ? "bg-primary/10 border-primary/20 rounded-tr-none text-on-surface"
        : "bg-surface-container border-outline-variant rounded-tl-none text-on-surface"
    }`;
    body.textContent = comment.message;

    column.appendChild(head);
    column.appendChild(body);

    item.appendChild(avatar);
    item.appendChild(column);
    list.appendChild(item);
  });
}

function renderActivity(activity) {
  const list = document.querySelector("#activityList");
  list.innerHTML = "";
  if (!activity.length) {
    list.innerHTML =
      '<p class="text-sm text-on-surface-variant bg-surface-variant rounded-xl border border-outline-variant px-4 py-3">Ingen aktivitet registrert ennå.</p>';
    return;
  }

  activity.forEach((entry) => {
    const item = document.createElement("article");
    item.className =
      "p-4 bg-surface-variant hover:bg-surface-container-highest rounded-xl border border-transparent hover:border-outline-variant transition-all";

    const head = document.createElement("div");
    head.className = "flex items-center justify-between mb-1.5";
    const action = document.createElement("span");
    action.className = "text-xs font-bold text-on-surface";
    action.textContent = ACTIVITY_LABELS[entry.action] || entry.action;
    const date = document.createElement("span");
    date.className = "text-[10px] text-on-surface-variant font-medium";
    date.textContent = formatDate(entry.created_at);
    head.appendChild(action);
    head.appendChild(date);

    const body = document.createElement("p");
    body.className = "text-[11px] text-on-surface-variant";
    const actor = entry.actor_username ? `${entry.actor_username}: ` : "";
    body.textContent = `${actor}${localizeActivityDetails(entry)}`;

    item.appendChild(head);
    item.appendChild(body);
    list.appendChild(item);
  });
}

function renderTicketDetail(ticket, currentUser) {
  document.querySelector("#ticketTitle").textContent = `#${ticket.id} ${ticket.subject}`;
  const ticketNumber = document.querySelector("#ticketNumberLabel");
  if (ticketNumber) ticketNumber.textContent = `Sak #${ticket.id}`;
  document.querySelector("#ticketSubtitle").textContent = `Innsender: ${ticket.owner_username || "Ukjent"}`;
  document.querySelector("#detailRequester").textContent = ticket.owner_username || "Ukjent";
  document.querySelector("#detailAssignee").textContent = ticket.claimed_by_username || "Ikke tildelt";
  document.querySelector("#detailCreatedAt").textContent = formatDate(ticket.created_at);
  document.querySelector("#detailUpdatedAt").textContent = `Oppdatert ${formatDate(ticket.updated_at)}`;
  document.querySelector("#detailMessage").textContent = ticket.message;

  const statusBadge = document.querySelector("#detailStatusBadge");
  const statusColors = {
    open: "bg-red-500/10 text-red-400 border border-red-500/20",
    in_progress: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
    resolved: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
  };
  statusBadge.className = `inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider ${statusColors[ticket.status] || ""}`;
  statusBadge.textContent = STATUS_LABELS[ticket.status] || ticket.status;

  const priorityBadge = document.querySelector("#detailPriorityBadge");
  const priorityColors = {
    high: "bg-surface-variant text-red-400 border border-outline-variant",
    medium: "bg-surface-variant text-amber-400 border border-outline-variant",
    low: "bg-surface-variant text-emerald-400 border border-outline-variant"
  };
  priorityBadge.className = `inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider ${priorityColors[ticket.priority] || ""}`;
  priorityBadge.textContent = PRIORITY_LABELS[ticket.priority] || ticket.priority;

  const adminControls = document.querySelector("#adminControls");
  const claimButton = document.querySelector("#claimDetailBtn");
  if (currentUser.role === "admin") {
    adminControls.classList.remove("hidden");
    document.querySelector("#adminStatus").value = ticket.status;
    document.querySelector("#adminPriority").value = ticket.priority;
    if (ticket.claimed_by_username) {
      claimButton.disabled = true;
      claimButton.textContent = `Tildelt ${ticket.claimed_by_username}`;
    } else {
      claimButton.disabled = false;
      claimButton.textContent = "Tildel sak";
    }
  } else {
    adminControls.classList.add("hidden");
  }
}

async function loadTicketDetail(currentUser, ticketId) {
  const { response, data } = await apiFetch(`/tickets/${ticketId}`);
  if (!response.ok || !data.success) throw new Error(data.error || "Kunne ikke laste saksdetaljer.");
  renderTicketDetail(data.ticket, currentUser);
  renderComments(data.comments);
  renderActivity(data.activity);
}

async function initTicketDetailPage() {
  const title = document.querySelector("#ticketTitle");
  if (!title) return;

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    window.location.href = "/index.html";
    return;
  }

  const ticketId = getTicketIdFromLocation();
  if (!ticketId) {
    window.location.href = "/tickets.html";
    return;
  }

  const detailMessage = document.querySelector("#detailMessageBox");
  const commentMessage = document.querySelector("#commentFormMessage");

  const refreshDetail = async () => {
    try {
      await loadTicketDetail(currentUser, ticketId);
    } catch (error) {
      showMessage(detailMessage, error.message, "error");
    }
  };

  document.querySelector("#commentForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const textArea = document.querySelector("#commentMessage");
    const submitBtn = document.querySelector("#commentSubmitBtn");
    const message = textArea.value.trim();
    if (!message) {
      showMessage(commentMessage, "Kommentarmelding er påkrevd.", "error");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Publiserer...";
    try {
      const { response, data } = await apiFetch(`/tickets/${ticketId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message })
      });
      if (!response.ok || !data.success) throw new Error(data.error || "Kunne ikke publisere kommentar.");
      textArea.value = "";
      showMessage(commentMessage, "Kommentar publisert.", "success");
      await refreshDetail();
    } catch (error) {
      showMessage(commentMessage, error.message, "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Publiser kommentar";
    }
  });

  const adminSaveButton = document.querySelector("#saveAdminChangesBtn");
  adminSaveButton.addEventListener("click", async () => {
    const status = document.querySelector("#adminStatus").value;
    const priority = document.querySelector("#adminPriority").value;
    adminSaveButton.disabled = true;
    adminSaveButton.textContent = "Lagrer...";
    try {
      const { response, data } = await apiFetch(`/tickets/${ticketId}/admin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, priority })
      });
      if (!response.ok || !data.success) throw new Error(data.error || "Kunne ikke oppdatere sak.");
      showMessage(detailMessage, "Sak oppdatert.", "success");
      await refreshDetail();
    } catch (error) {
      showMessage(detailMessage, error.message, "error");
    } finally {
      adminSaveButton.disabled = false;
      adminSaveButton.textContent = "Lagre endringer";
    }
  });

  const claimButton = document.querySelector("#claimDetailBtn");
  claimButton.addEventListener("click", async () => {
    claimButton.disabled = true;
    claimButton.textContent = "Tildeler...";
    try {
      await claimTicket(ticketId);
      showMessage(detailMessage, "Sak tildelt.", "success");
      await refreshDetail();
    } catch (error) {
      showMessage(detailMessage, error.message, "error");
      claimButton.disabled = false;
      claimButton.textContent = "Tildel sak";
    }
  });

  await refreshDetail();
}

document.addEventListener("DOMContentLoaded", async () => {
  await initLoginPage();
  await initDashboardPage();
  await initTicketsListPage();
  await initAnalyticsPage();
  await initTicketDetailPage();
});
