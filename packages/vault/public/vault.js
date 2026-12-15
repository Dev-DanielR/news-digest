(() => {
  const lsKey = "nd_vault_token";
  const themeKey = "nd_vault_theme";
  const lastInboxKey = "nd_vault_last_inbox";
  const UNGROUPED = "__ungrouped__";
  const $ = (id) => document.getElementById(id);

  let token = localStorage.getItem(lsKey) || "";
  let route = { view: "main", inboxId: null, storyId: null, noteId: null };
  let backgroundRoute = { view: "main", inboxId: null, storyId: null, noteId: null };
  let lastMainRoute = { view: "main", inboxId: null, storyId: null, noteId: null };
  let inboxes = [];
  let inboxNotes = [];
  let storyIndex = []; // { id, title, summary, updated_at, notes, unread, catchupNew }
  let storyCache = new Map();
  let inboxFormTags = new Set();
  /** @type {{ slug: string, label: string }[]} */
  let centralTags = [];
  let drawerOpen = false;
  let cachedTokens = [];
  const inboxMgmt = {
    mode: "list",
    editingId: null,
    multi: false,
    selected: new Set(),
    query: "",
  };
  const tokenMgmt = {
    mode: "list",
    multi: false,
    selected: new Set(),
    query: "",
  };

  try {
    localStorage.removeItem("nd_vault_tag_catalog");
  } catch {
    /* ignore */
  }

  $("token").value = token;

  function emptyHtml(title, hint, ctaHtml) {
    return (
      '<div class="empty"><strong>' +
      esc(title) +
      "</strong>" +
      esc(hint) +
      (ctaHtml || "") +
      "</div>"
    );
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  function showLoading(el) {
    if (!el) return;
    el.innerHTML = '<div class="loading">Loading</div>';
  }

  const ICONS = {
    edit:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    trash:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ban:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.6 5.6l12.8 12.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    check:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    eyeOff:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10 10 0 0 1 12 5c5 0 9 4 10 7-.4 1.2-1.2 2.5-2.3 3.6M6.1 6.1C4.5 7.4 3.4 9 3 12c1 3 5 7 9 7 1.3 0 2.5-.3 3.6-.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    key:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 2l-2 2m-7.6 7.6a5 5 0 1 1-2.8 2.8L3 21l-1-4 5.6-5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  function isSessionToken(row) {
    return !!(token && row && row.prefix && token.startsWith(row.prefix));
  }

  function confirmRevokeTokens(ids) {
    const rows = ids.map((id) => cachedTokens.find((t) => t.id === id)).filter(Boolean);
    const masters = rows.filter(isSessionToken);
    if (masters.length) {
      const names = masters.map((t) => '"' + t.name + '"').join(", ");
      return confirm(
        "Revoke master session token " +
          names +
          "?\n\nThis is the session token used by this UI. Revoking it will sign out until you paste another ndv_ token on Tokens."
      );
    }
    if (ids.length === 1) {
      const name = (rows[0] && rows[0].name) || "token";
      return confirm('Revoke token "' + name + '"?');
    }
    return confirm("Revoke " + ids.length + " tokens?");
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    if (next === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    localStorage.setItem(themeKey, next);
    const light = $("themeLight");
    const dark = $("themeDark");
    if (light) light.setAttribute("aria-pressed", next === "light" ? "true" : "false");
    if (dark) dark.setAttribute("aria-pressed", next === "dark" ? "true" : "false");
  }
  applyTheme(localStorage.getItem(themeKey) || "light");
  $("themeLight").onclick = () => applyTheme("light");
  $("themeDark").onclick = () => applyTheme("dark");

  async function api(path, opts = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    if (token) headers.Authorization = "Bearer " + token;
    const res = await fetch("/v1" + path, Object.assign({}, opts, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || res.statusText);
    return data;
  }

  function extractText(body) {
    if (!body || !Array.isArray(body.events)) return "";
    const parts = [];
    for (const ev of body.events) {
      const t = String(ev.type || "");
      if (t.includes("TEXT_MESSAGE") && typeof (ev.delta || ev.content) === "string") {
        parts.push(ev.delta || ev.content);
      }
      if (t === "MESSAGES_SNAPSHOT" && Array.isArray(ev.messages)) {
        for (const m of ev.messages) {
          if (typeof m.content === "string") parts.push(m.content);
        }
      }
    }
    return parts.join("").trim();
  }

  function formatWhen(iso) {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  }

  /* —— Central tags (tags_cache via GET /v1/tags) —— */
  async function loadCentralTags() {
    if (!token) {
      centralTags = [];
      return;
    }
    try {
      const data = await api("/tags");
      centralTags = (data.tags || [])
        .filter((t) => t && t.slug && !t.archived_at)
        .map((t) => ({
          slug: String(t.slug),
          label: String(t.label || t.slug),
        }))
        .sort((a, b) => a.slug.localeCompare(b.slug));
    } catch {
      centralTags = [];
    }
  }

  function pillOptions(selected) {
    const bySlug = new Map(centralTags.map((t) => [t.slug, t]));
    for (const slug of selected || []) {
      if (!bySlug.has(slug)) bySlug.set(slug, { slug, label: slug });
    }
    return [...bySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  }

  /* —— Router —— */
  function parseHash() {
    const raw = (location.hash || "#/").replace(/^#/, "") || "/";
    const parts = raw.split("/").filter(Boolean);
    if (parts[0] === "settings") {
      return { view: "settings", inboxId: null, storyId: null, noteId: null };
    }
    if (parts[0] === "inboxes" || parts[0] === "tags") {
      return { view: "inboxes", inboxId: null, storyId: null, noteId: null };
    }
    if (parts[0] === "tokens") {
      return { view: "tokens", inboxId: null, storyId: null, noteId: null };
    }
    let inboxId = null;
    let storyId = null;
    let noteId = null;
    if (parts[0] === "inbox" && parts[1]) {
      inboxId = decodeURIComponent(parts[1]);
      if (parts[2] === "story" && parts[3]) {
        storyId = decodeURIComponent(parts[3]);
        if (parts[4] === "note" && parts[5]) {
          noteId = decodeURIComponent(parts[5]);
        }
      }
    }
    return { view: "main", inboxId, storyId, noteId };
  }

  function hashFor(r) {
    if (r.view === "settings") return "#/settings";
    if (r.view === "inboxes") return "#/inboxes";
    if (r.view === "tokens") return "#/tokens";
    if (!r.inboxId) return "#/";
    let h = "#/inbox/" + encodeURIComponent(r.inboxId);
    if (r.storyId) {
      h += "/story/" + encodeURIComponent(r.storyId);
      if (r.noteId) h += "/note/" + encodeURIComponent(r.noteId);
    }
    return h;
  }

  function snapshotBackground(from) {
    if (from.view === "main") {
      return {
        view: "main",
        inboxId: from.inboxId,
        storyId: from.storyId,
        noteId: from.noteId,
      };
    }
    if (from.view === "inboxes") {
      return { view: "inboxes", inboxId: null, storyId: null, noteId: null };
    }
    if (from.view === "tokens") {
      return { view: "tokens", inboxId: null, storyId: null, noteId: null };
    }
    return backgroundRoute;
  }

  function navigate(partial, replace) {
    const next = Object.assign({}, route, partial);
    if (partial.view === "settings") {
      if (route.view === "main" || route.view === "inboxes" || route.view === "tokens") {
        backgroundRoute = snapshotBackground(route);
      }
      next.inboxId = null;
      next.storyId = null;
      next.noteId = null;
    }
    if (partial.view === "inboxes" || partial.view === "tokens") {
      next.inboxId = null;
      next.storyId = null;
      next.noteId = null;
    }
    if (partial.inboxId !== undefined && partial.storyId === undefined && partial.noteId === undefined) {
      next.storyId = null;
      next.noteId = null;
    }
    if (partial.storyId !== undefined && partial.noteId === undefined && !("noteId" in partial)) {
      next.noteId = null;
    }
    const h = hashFor(next);
    if (replace) {
      history.replaceState(null, "", h);
      applyRoute();
      return;
    }
    if (location.hash !== h) location.hash = h;
    else applyRoute();
  }

  function closeSettings() {
    const h = hashFor(backgroundRoute);
    if (location.hash !== h) location.hash = h;
    else applyRoute();
  }

  function setActiveView(view) {
    const main = $("viewMain");
    const inboxes = $("viewInboxes");
    const tokens = $("viewTokens");
    if (main) main.hidden = view !== "main";
    if (inboxes) inboxes.hidden = view !== "inboxes";
    if (tokens) tokens.hidden = view !== "tokens";
  }

  function underlyingSettingsView() {
    if (backgroundRoute.view === "inboxes") return "inboxes";
    if (backgroundRoute.view === "tokens") return "tokens";
    return "main";
  }

  function setDrawerOpen(open) {
    const drawer = $("settingsDrawer");
    const btn = $("menuBtn");
    if (!drawer || !btn) return;
    const wasOpen = drawerOpen;
    drawerOpen = open;
    document.body.classList.toggle("drawer-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "Close settings" : "Open settings");

    if (open) {
      drawer.hidden = false;
      requestAnimationFrame(() => {
        drawer.classList.add("is-open");
        if (!wasOpen) {
          const closeBtn = $("closeSettings");
          if (closeBtn) closeBtn.focus();
        }
      });
      return;
    }

    drawer.classList.remove("is-open");
    const hide = () => {
      if (!drawerOpen) drawer.hidden = true;
      drawer.removeEventListener("transitionend", hide);
    };
    drawer.addEventListener("transitionend", hide);
    window.setTimeout(hide, 280);
    if (wasOpen) btn.focus();
  }

  function mobilePaneFromRoute() {
    if (route.noteId) return "note";
    if (route.storyId) return "timeline";
    return "stories";
  }

  function syncMobilePane() {
    const pane = mobilePaneFromRoute();
    document.querySelectorAll(".desk > .pane").forEach((sec) => {
      sec.classList.toggle("active-pane", sec.dataset.pane === pane);
    });
  }

  function inboxLabel(id) {
    const ib = inboxes.find((i) => i.id === id);
    return (ib && ib.name) || "Inbox";
  }

  function storyLabel(id) {
    if (!id) return "";
    if (id === UNGROUPED) return "Ungrouped";
    const entry = storyIndex.find((s) => s.id === id);
    return (entry && entry.title) || "Story";
  }

  function noteLabel(id) {
    if (!id) return "";
    for (const s of storyIndex) {
      const n = s.notes.find((x) => x.id === id);
      if (n) return n.title || "Note";
    }
    return "Note";
  }

  function renderBreadcrumbs() {
    const list = $("crumbList");
    if (!list) return;
    list.innerHTML = "";
    const crumbs = [];
    if (route.view === "inboxes") {
      crumbs.push({
        label: "Reading",
        href: hashFor(lastMainRoute),
        current: false,
      });
      crumbs.push({
        label: "Inboxes",
        href: null,
        current: true,
      });
    } else if (route.view === "tokens") {
      crumbs.push({
        label: "Reading",
        href: hashFor(lastMainRoute),
        current: false,
      });
      crumbs.push({
        label: "Tokens",
        href: null,
        current: true,
      });
    } else if (!route.inboxId) {
      crumbs.push({ label: "Choose inbox", href: null, current: true });
    } else {
      crumbs.push({
        label: inboxLabel(route.inboxId),
        href: route.storyId ? hashFor({ view: "main", inboxId: route.inboxId }) : null,
        current: !route.storyId,
      });
      if (route.storyId) {
        crumbs.push({
          label: storyLabel(route.storyId),
          href: route.noteId
            ? hashFor({ view: "main", inboxId: route.inboxId, storyId: route.storyId })
            : null,
          current: !route.noteId,
        });
      }
      if (route.noteId) {
        crumbs.push({
          label: noteLabel(route.noteId),
          href: null,
          current: true,
        });
      }
    }
    crumbs.forEach((c, i) => {
      const li = document.createElement("li");
      if (c.current || !c.href) {
        const span = document.createElement("span");
        span.className = "crumb current";
        span.textContent = c.label;
        if (c.current) span.setAttribute("aria-current", "page");
        li.appendChild(span);
      } else {
        const a = document.createElement("a");
        a.className = "crumb";
        a.href = c.href;
        a.textContent = c.label;
        li.appendChild(a);
      }
      list.appendChild(li);
      if (i < crumbs.length - 1) {
        const sep = document.createElement("li");
        sep.className = "crumb-sep";
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "/";
        list.appendChild(sep);
      }
    });
  }

  function clearNoteActions() {
    const el = $("noteActions");
    if (el) el.innerHTML = "";
  }

  async function applyRoute() {
    const prev = route;
    route = parseHash();
    const isSettings = route.view === "settings";
    if (
      isSettings &&
      (prev.view === "main" || prev.view === "inboxes" || prev.view === "tokens")
    ) {
      backgroundRoute = snapshotBackground(prev);
    }
    setDrawerOpen(isSettings);

    if (isSettings) {
      setActiveView(underlyingSettingsView());
      await refreshSettings();
      return;
    }

    if (route.view === "inboxes") {
      if (/^#\/tags\/?$/.test(location.hash || "")) {
        history.replaceState(null, "", "#/inboxes");
      }
      backgroundRoute = { view: "inboxes", inboxId: null, storyId: null, noteId: null };
      setActiveView("inboxes");
      renderBreadcrumbs();
      await loadInboxManagement();
      return;
    }

    if (route.view === "tokens") {
      backgroundRoute = { view: "tokens", inboxId: null, storyId: null, noteId: null };
      setActiveView("tokens");
      renderBreadcrumbs();
      await loadTokenManagement();
      return;
    }

    lastMainRoute = {
      view: "main",
      inboxId: route.inboxId,
      storyId: route.storyId,
      noteId: route.noteId,
    };
    backgroundRoute = lastMainRoute;
    setActiveView("main");

    await ensureInboxes();
    fillInboxSelect();

    if (!token) {
      $("storyList").innerHTML = emptyHtml(
        "Authenticate first",
        "Save or bootstrap a vault session token on Tokens.",
        ' <a href="#/tokens">Manage tokens</a>'
      );
      $("timelineList").innerHTML = "";
      $("detailView").innerHTML = "";
      $("markStoryRead").hidden = true;
      clearNoteActions();
      renderBreadcrumbs();
      syncMobilePane();
      return;
    }

    if (!route.inboxId) {
      const last = localStorage.getItem(lastInboxKey);
      if (last && inboxes.some((i) => i.id === last)) {
        route.inboxId = last;
        history.replaceState(null, "", hashFor(route));
        lastMainRoute = {
          view: "main",
          inboxId: route.inboxId,
          storyId: null,
          noteId: null,
        };
        backgroundRoute = lastMainRoute;
      } else if (inboxes.length === 1) {
        route.inboxId = inboxes[0].id;
        history.replaceState(null, "", hashFor(route));
        lastMainRoute = {
          view: "main",
          inboxId: route.inboxId,
          storyId: null,
          noteId: null,
        };
        backgroundRoute = lastMainRoute;
      } else {
        $("storyList").innerHTML = inboxes.length
          ? emptyHtml(
              "Choose an inbox",
              "Open Settings and pick a reading inbox.",
              ' <a href="#/settings">Open Settings</a>'
            )
          : emptyHtml(
              "No inboxes",
              "Create an inbox with tags that match Central notes.",
              ' <a href="#/inboxes">Manage inboxes</a>'
            );
        $("timelineList").innerHTML = emptyHtml(
          "No story selected",
          "Open a story to see its notes."
        );
        $("detailView").innerHTML = emptyHtml("No note selected", "Open a note to read it.");
        $("markStoryRead").hidden = true;
        clearNoteActions();
        renderBreadcrumbs();
        syncMobilePane();
        await refreshSync();
        return;
      }
    }

    if (!inboxes.some((i) => i.id === route.inboxId)) {
      route.inboxId = null;
      route.storyId = null;
      route.noteId = null;
      history.replaceState(null, "", "#/");
      $("storyList").innerHTML = emptyHtml(
        "Choose an inbox",
        "Open Settings and pick a reading inbox.",
        ' <a href="#/settings">Open Settings</a>'
      );
      $("timelineList").innerHTML = emptyHtml(
        "No story selected",
        "Open a story to see its notes."
      );
      $("detailView").innerHTML = emptyHtml("No note selected", "Open a note to read it.");
      $("markStoryRead").hidden = true;
      clearNoteActions();
      renderBreadcrumbs();
      syncMobilePane();
      await refreshSync();
      return;
    }

    localStorage.setItem(lastInboxKey, route.inboxId);
    $("inboxSelect").value = route.inboxId;

    await loadStoryIndex();
    renderStoryList();

    if (route.storyId) {
      const entry = storyIndex.find((s) => s.id === route.storyId);
      if (!entry && route.storyId !== UNGROUPED) {
        route.storyId = null;
        route.noteId = null;
        history.replaceState(null, "", hashFor(route));
      }
    }

    if (route.storyId) {
      const entry = storyIndex.find((s) => s.id === route.storyId);
      renderTimeline(entry || ungroupedEntry());
      $("markStoryRead").hidden = route.storyId === UNGROUPED;
    } else {
      $("timelineList").innerHTML = emptyHtml("No story selected", "Open a story to see its notes.");
      $("markStoryRead").hidden = true;
    }

    if (route.noteId) {
      await openNote(route.noteId, { fromRoute: true });
    } else {
      $("detailView").innerHTML = emptyHtml("No note selected", "Open a note to read it.");
      clearNoteActions();
    }

    renderBreadcrumbs();
    syncMobilePane();
    await refreshSync();
  }

  function ungroupedEntry() {
    return storyIndex.find((s) => s.id === UNGROUPED) || {
      id: UNGROUPED,
      title: "Ungrouped",
      summary: null,
      updated_at: "",
      notes: [],
      unread: 0,
    };
  }

  /* —— Sync —— */
  function setSyncDetail(fields) {
    const status = $("syncDetailStatus");
    const central = $("syncDetailCentral");
    const lastPull = $("syncDetailLastPull");
    const errRow = $("syncDetailErrorRow");
    const err = $("syncDetailError");
    if (status) {
      status.textContent = fields.status || "—";
      status.className = fields.statusClass || "";
    }
    if (central) central.textContent = fields.central || "—";
    if (lastPull) lastPull.textContent = fields.lastPull || "—";
    if (errRow && err) {
      if (fields.error) {
        errRow.hidden = false;
        err.textContent = fields.error;
        err.className = "status err";
      } else {
        errRow.hidden = true;
        err.textContent = "—";
        err.className = "";
      }
    }
  }

  function formatPullAt(iso) {
    if (!iso) return "never";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString();
  }

  async function refreshSync() {
    if (!token) {
      setSyncDetail({
        status: "No vault token",
        statusClass: "status warn",
        central: "—",
        lastPull: "—",
      });
      return;
    }
    try {
      const s = await api("/sync/status");
      const bits = [];
      if (!s.logged_in) bits.push("Not logged in");
      else bits.push("Logged in");
      if (!s.has_inbox_tags) bits.push("No inbox tags");
      setSyncDetail({
        status: bits.join(" · "),
        statusClass: "status " + (s.last_error ? "err" : s.logged_in ? "ok" : "warn"),
        central: s.central_base_url || (s.logged_in ? "—" : "Not configured"),
        lastPull: formatPullAt(s.last_pull_at),
        error: s.last_error || "",
      });
    } catch (e) {
      setSyncDetail({
        status: String(e.message || e),
        statusClass: "status err",
        central: "—",
        lastPull: "—",
        error: String(e.message || e),
      });
    }
  }

  async function checkBootstrap() {
    try {
      const s = await fetch("/v1/tokens/bootstrap-status").then((r) => r.json());
      const banner = $("setupBanner");
      const bootBtn = $("bootstrapBtn");
      if (bootBtn) bootBtn.disabled = !s.needs_bootstrap;
      if (!banner) return;
      if (s.needs_bootstrap && !token) {
        banner.hidden = false;
        banner.className = "banner warn";
        banner.textContent =
          "No vault token yet. Bootstrap here, create an inbox with your tags, then return to Reading and Refresh.";
        return;
      }
      if (!s.needs_bootstrap && !token) {
        banner.hidden = false;
        banner.className = "banner warn";
        banner.textContent =
          "Bootstrap is unavailable because vault tokens already exist. Paste a saved ndv_ token below, or mint one via CLI (vault token-mint).";
        return;
      }
      banner.hidden = true;
    } catch {
      /* ignore */
    }
  }

  /* —— Inboxes —— */
  async function ensureInboxes() {
    if (!token) {
      inboxes = [];
      return;
    }
    try {
      const data = await api("/inboxes");
      inboxes = data.inboxes || [];
    } catch {
      inboxes = [];
    }
  }

  function fillInboxSelect() {
    const sel = $("inboxSelect");
    if (!sel) return;
    const cur =
      (route.view === "main"
        ? route.inboxId
        : backgroundRoute.view === "main"
          ? backgroundRoute.inboxId
          : null) ||
      localStorage.getItem(lastInboxKey) ||
      "";
    sel.innerHTML = '<option value="">Select inbox…</option>';
    for (const ib of inboxes) {
      const opt = document.createElement("option");
      opt.value = ib.id;
      opt.textContent = ib.name;
      sel.appendChild(opt);
    }
    sel.value = cur;
  }

  $("inboxSelect").onchange = () => {
    const id = $("inboxSelect").value || null;
    if (id) localStorage.setItem(lastInboxKey, id);
    lastMainRoute = { view: "main", inboxId: id, storyId: null, noteId: null };
    backgroundRoute = lastMainRoute;
    if (route.view === "settings") return;
    navigate({ view: "main", inboxId: id, storyId: null, noteId: null });
  };

  /* —— Story compose —— */
  async function fetchStoryMeta(id) {
    if (storyCache.has(id)) return storyCache.get(id);
    try {
      const { story } = await api("/stories/" + encodeURIComponent(id));
      storyCache.set(id, story);
      return story;
    } catch {
      storyCache.set(id, null);
      return null;
    }
  }

  async function loadStoryIndex() {
    const root = $("storyList");
    showLoading(root);
    $("refreshStories").disabled = true;
    try {
      const unread = $("unreadOnly").checked;
      const hideRetracted = $("hideRetracted").checked;
      const catchup = $("catchupOnly").checked;
      const q = new URLSearchParams();
      if (unread) q.set("unread", "true");
      if (hideRetracted) q.set("include_retracted", "false");
      const { notes } = await api(
        "/inboxes/" + encodeURIComponent(route.inboxId) + "/notes?" + q.toString()
      );
      inboxNotes = notes || [];

      let catchupIds = null;
      if (catchup) {
        try {
          const data = await api(
            "/catchup/stories?inbox_id=" + encodeURIComponent(route.inboxId)
          );
          catchupIds = new Set((data.stories || []).map((r) => (r.story || r).id));
        } catch {
          catchupIds = new Set();
        }
      }

      const byStory = new Map();
      const ungrouped = [];
      for (const n of inboxNotes) {
        const sids = Array.isArray(n.story_ids) ? n.story_ids : [];
        if (!sids.length) {
          ungrouped.push(n);
          continue;
        }
        for (const sid of sids) {
          if (!byStory.has(sid)) byStory.set(sid, []);
          byStory.get(sid).push(n);
        }
      }

      const ids = [...byStory.keys()];
      await Promise.all(ids.map((id) => fetchStoryMeta(id)));

      const entries = [];
      for (const sid of ids) {
        if (catchupIds && !catchupIds.has(sid)) continue;
        const meta = storyCache.get(sid);
        const notesFor = byStory.get(sid) || [];
        notesFor.sort((a, b) => (a.version_at < b.version_at ? 1 : -1));
        const unreadCount = notesFor.filter((n) => !n.read_at).length;
        const maxNote = notesFor[0] && notesFor[0].version_at;
        entries.push({
          id: sid,
          title: (meta && meta.title) || sid,
          summary: meta && meta.summary,
          updated_at: (meta && meta.updated_at) || maxNote || "",
          notes: notesFor,
          unread: unreadCount,
        });
      }

      if (ungrouped.length && !catchup) {
        ungrouped.sort((a, b) => (a.version_at < b.version_at ? 1 : -1));
        entries.push({
          id: UNGROUPED,
          title: "Ungrouped",
          summary: "Notes without a story",
          updated_at: ungrouped[0] ? ungrouped[0].version_at : "",
          notes: ungrouped,
          unread: ungrouped.filter((n) => !n.read_at).length,
        });
      }

      entries.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
      storyIndex = entries;
    } catch (e) {
      storyIndex = [];
      root.innerHTML = '<div class="muted status err">' + esc(e.message || e) + "</div>";
    } finally {
      $("refreshStories").disabled = false;
    }
  }

  function renderStoryList() {
    const root = $("storyList");
    if (!storyIndex.length) {
      root.innerHTML = emptyHtml(
        "No stories",
        "Refresh to pull from Central, or loosen the filters.",
        ' <a href="#/settings">Settings</a>'
      );
      return;
    }
    root.innerHTML = "";
    for (const s of storyIndex) {
      const div = document.createElement("div");
      div.className = "item" + (route.storyId === s.id ? " active" : "");
      const unread =
        s.unread > 0 ? "<span class='badge unread'>" + s.unread + " unread</span> " : "";
      div.innerHTML =
        unread +
        "<div class='item-title'>" +
        esc(s.title) +
        "</div>" +
        "<div class='item-meta'>" +
        esc(formatWhen(s.updated_at)) +
        (s.notes.length ? " · " + s.notes.length + " note(s)" : "") +
        "</div>";
      div.onclick = () => navigate({ storyId: s.id, noteId: null });
      root.appendChild(div);
    }
  }

  function renderTimeline(entry) {
    const root = $("timelineList");
    if (!entry || !entry.notes.length) {
      root.innerHTML = emptyHtml("No notes", "This story has no notes in the inbox.");
      return;
    }
    root.innerHTML = "";
    if (entry.summary) {
      const sum = document.createElement("p");
      sum.className = "muted timeline-summary";
      sum.textContent = entry.summary;
      root.appendChild(sum);
    }
    for (const n of entry.notes) {
      const div = document.createElement("div");
      div.className = "item" + (route.noteId === n.id ? " active" : "");
      const badge =
        n.status === "retracted" ? "<span class='badge retracted'>retracted</span> " : "";
      const read = n.read_at ? "" : "<span class='badge unread'>unread</span> ";
      div.innerHTML =
        read +
        badge +
        "<div class='item-title'>" +
        esc(n.title) +
        "</div>" +
        "<div class='item-meta'>" +
        esc(formatWhen(n.version_at)) +
        (n.tags && n.tags.length ? " · " + esc(n.tags.join(", ")) : "") +
        "</div>";
      div.onclick = () => navigate({ noteId: n.id });
      root.appendChild(div);
    }
  }

  async function openNote(id, opts = {}) {
    $("detailView").innerHTML = '<div class="loading">Loading</div>';
    clearNoteActions();
    try {
      const { note } = await api("/notes/" + encodeURIComponent(id));
      const wasUnread = !note.read_at;
      if (wasUnread) {
        try {
          await api("/notes/" + encodeURIComponent(id) + "/read", {
            method: "POST",
            body: JSON.stringify({ read: true }),
          });
          note.read_at = new Date().toISOString();
          for (const s of storyIndex) {
            const n = s.notes.find((x) => x.id === id);
            if (n) {
              n.read_at = note.read_at;
              s.unread = s.notes.filter((x) => !x.read_at).length;
            }
          }
        } catch {
          /* keep reading */
        }
      }
      const text = extractText(note.body);
      const isRead = Boolean(note.read_at);
      const actions = $("noteActions");
      actions.innerHTML =
        "<button type='button' id='markRead' class='ghost icon-btn' title='" +
        (isRead ? "Mark unread" : "Mark read") +
        "' aria-label='" +
        (isRead ? "Mark unread" : "Mark read") +
        "'>" +
        (isRead ? ICONS.eyeOff : ICONS.check) +
        "</button>";
      $("detailView").innerHTML =
        "<h2 class='detail-title'>" +
        esc(note.title) +
        "</h2>" +
        "<pre class='prose-block'>" +
        esc(text || JSON.stringify(note.body, null, 2)) +
        "</pre>";
      $("markRead").onclick = async () => {
        await api("/notes/" + encodeURIComponent(id) + "/read", {
          method: "POST",
          body: JSON.stringify({ read: !isRead }),
        });
        await openNote(id);
        await loadStoryIndex();
        renderStoryList();
        const entry = storyIndex.find((s) => s.id === route.storyId);
        if (entry) renderTimeline(entry);
        renderBreadcrumbs();
      };
      if (wasUnread || opts.refreshLists) {
        renderStoryList();
        const entry = storyIndex.find((s) => s.id === route.storyId);
        if (entry) renderTimeline(entry);
      }
      renderBreadcrumbs();
    } catch (e) {
      clearNoteActions();
      $("detailView").innerHTML =
        '<div class="muted status err">' + esc(e.message || e) + "</div>";
    }
  }

  $("markStoryRead").onclick = async () => {
    if (!route.storyId || route.storyId === UNGROUPED) return;
    try {
      await api("/stories/" + encodeURIComponent(route.storyId) + "/read", {
        method: "POST",
        body: "{}",
      });
      await loadStoryIndex();
      renderStoryList();
    } catch (e) {
      alert(e.message || e);
    }
  };

  $("unreadOnly").onchange = () => applyRoute();
  $("hideRetracted").onchange = () => applyRoute();
  $("catchupOnly").onchange = () => applyRoute();
  $("refreshStories").onclick = async () => {
    const btn = $("refreshStories");
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.classList.add("is-busy");
    try {
      if (token) {
        const r = await api("/sync/pull", { method: "POST", body: "{}" });
        if (!r.ok) alert(r.error || "Pull failed");
        storyCache.clear();
        await loadCentralTags();
        await refreshSync();
      }
    } catch (e) {
      alert(e.message);
    } finally {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.classList.remove("is-busy");
    }
    await applyRoute();
  };

  /* —— Settings —— */
  function syncItemMoreButton(el) {
    const more = el.querySelector("[data-act='more']");
    if (!more) return;
    const open = el.classList.contains("open-actions");
    more.textContent = open ? "×" : "⋯";
    more.setAttribute("aria-label", open ? "Close actions" : "Actions");
    more.setAttribute("title", open ? "Close" : "Actions");
  }

  function setItemActionsOpen(div, open) {
    document.querySelectorAll(".item.open-actions").forEach((el) => {
      if (el === div) return;
      el.classList.remove("open-actions");
      syncItemMoreButton(el);
    });
    div.classList.toggle("open-actions", !!open);
    syncItemMoreButton(div);
  }

  function wireItemMore(div) {
    const more = div.querySelector("[data-act='more']");
    if (!more) return;
    more.onclick = (ev) => {
      ev.stopPropagation();
      setItemActionsOpen(div, !div.classList.contains("open-actions"));
    };
  }

  function setMinted(text) {
    for (const id of ["minted", "sessionSecret"]) {
      const el = $(id);
      if (!el) continue;
      if (!text) {
        el.hidden = true;
        el.textContent = "";
      } else {
        el.hidden = false;
        el.textContent = "Copy once: " + text;
      }
    }
  }

  function renderPillSet(container, options) {
    const {
      tags,
      selected,
      toggleable,
      onToggle,
      emptyHint,
    } = options;
    if (!container) return;
    container.innerHTML = "";
    if (emptyHint) container.dataset.emptyHint = emptyHint;
    if (!tags.length) {
      const span = document.createElement("span");
      span.className = "muted";
      span.style.fontSize = "13px";
      span.textContent = emptyHint || "None";
      container.appendChild(span);
      return;
    }
    for (const tag of tags) {
      const slug = typeof tag === "string" ? tag : tag.slug;
      const label = typeof tag === "string" ? tag : tag.label || tag.slug;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill" + (toggleable ? "" : " is-static");
      btn.textContent = label;
      btn.title = slug;
      btn.dataset.slug = slug;
      if (toggleable) {
        const on = selected && selected.has(slug);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
        if (on) btn.classList.add("is-selected");
        btn.onclick = (ev) => {
          ev.stopPropagation();
          if (onToggle) onToggle(slug);
        };
      }
      container.appendChild(btn);
    }
  }

  /** Reusable tagbox: collapsible search + selectable pills. Catalog from Central tags_cache. */
  function mountTagbox(root, options) {
    if (!root) return null;
    const { getSelected, onToggle, emptyHint } = options;
    const toggle = root.querySelector(".tagbox-toggle");
    const summary = root.querySelector("[data-tagbox-summary]");
    const input =
      root.querySelector(".tagbox-search input") ||
      root.querySelector("input[type='search']");
    const pills = root.querySelector(".tagbox-pills");

    function isOpen() {
      return root.classList.contains("is-open");
    }

    function setOpen(open) {
      root.classList.toggle("is-open", !!open);
      if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }

    function updateSummary(selected) {
      if (!summary) return;
      const n = selected ? selected.size : 0;
      summary.textContent = n === 0 ? "None selected" : n === 1 ? "1 selected" : n + " selected";
    }

    function visibleTags(selected) {
      const all = pillOptions(selected);
      const q = String((input && input.value) || "")
        .trim()
        .toLowerCase();
      if (!q) return all;
      return all.filter((t) => {
        if (selected && selected.has(t.slug)) return true;
        const label = String(t.label || "").toLowerCase();
        const slug = String(t.slug || "").toLowerCase();
        return label.includes(q) || slug.includes(q);
      });
    }

    function render() {
      const selected = getSelected ? getSelected() : new Set();
      updateSummary(selected);
      renderPillSet(pills, {
        tags: visibleTags(selected),
        selected,
        toggleable: true,
        emptyHint:
          emptyHint ||
          "No Central tags yet — Refresh on the reading desk to sync taxonomy.",
        onToggle: (slug) => {
          if (onToggle) onToggle(slug);
          render();
        },
      });
    }

    if (toggle && !toggle.dataset.tagboxBound) {
      toggle.dataset.tagboxBound = "1";
      toggle.addEventListener("click", () => setOpen(!isOpen()));
    }
    if (input && !input.dataset.tagboxBound) {
      input.dataset.tagboxBound = "1";
      input.addEventListener("input", () => render());
    }

    setOpen(isOpen());

    return {
      render,
      setOpen,
      isOpen,
      clearFilter() {
        if (input) input.value = "";
      },
      focus() {
        if (input) input.focus();
      },
    };
  }

  const inboxTagbox = mountTagbox($("inboxTagbox"), {
    getSelected: () => inboxFormTags,
    onToggle: (slug) => {
      if (inboxFormTags.has(slug)) inboxFormTags.delete(slug);
      else inboxFormTags.add(slug);
    },
    emptyHint: "No Central tags yet — Refresh on the reading desk to sync taxonomy.",
  });

  function renderInboxFormTags() {
    if (inboxTagbox) inboxTagbox.render();
  }

  function filteredInboxes() {
    const q = inboxMgmt.query.trim().toLowerCase();
    if (!q) return inboxes.slice();
    return inboxes.filter((ib) => {
      const name = String(ib.name || "").toLowerCase();
      const tags = (ib.tags || []).join(" ").toLowerCase();
      return name.includes(q) || tags.includes(q);
    });
  }

  function syncInboxToolbar() {
    const formOpen = inboxMgmt.mode === "form";
    const multi = inboxMgmt.multi && !formOpen;
    const top = $("inboxMgmtTop");
    const toolbar = $("inboxToolbar");
    const multiBtn = $("inboxMultiBtn");
    const selectAll = $("inboxSelectAllBtn");
    const delBtn = $("inboxDeleteBtn");
    const searchToggle = $("inboxSearchToggle");
    const searchField = $("inboxSearchField");
    if (top) {
      top.classList.toggle("is-form", formOpen);
      top.classList.toggle("is-multi", multi);
    }
    if (toolbar) toolbar.classList.toggle("is-multi", multi);
    if (multiBtn) {
      multiBtn.setAttribute("aria-pressed", multi ? "true" : "false");
      multiBtn.disabled = formOpen;
    }
    if (selectAll) {
      selectAll.hidden = !multi;
      selectAll.disabled = !multi || !filteredInboxes().length;
    }
    if (delBtn) {
      delBtn.hidden = !multi;
      delBtn.disabled = !multi || inboxMgmt.selected.size === 0;
    }
    const createBtn = $("inboxCreateBtn");
    if (createBtn) createBtn.disabled = formOpen;
    const compactSearch = formOpen || multi;
    if (searchField) searchField.hidden = compactSearch;
    if (searchToggle) searchToggle.hidden = !compactSearch;
  }

  function closeInboxForm() {
    inboxMgmt.mode = "list";
    inboxMgmt.editingId = null;
    inboxFormTags = new Set();
    const form = $("inboxForm");
    if (form) form.hidden = true;
    const list = $("inboxList");
    if (list) list.hidden = false;
    syncInboxToolbar();
  }

  function openInboxCreateForm() {
    inboxMgmt.multi = false;
    inboxMgmt.selected.clear();
    inboxMgmt.mode = "form";
    inboxMgmt.editingId = null;
    inboxFormTags = new Set();
    $("inboxFormTitle").textContent = "New inbox";
    $("inboxName").value = "";
    const submit = $("inboxFormSubmit");
    submit.title = "Create inbox";
    submit.setAttribute("aria-label", "Create inbox");
    submit.innerHTML = ICONS.check;
    if (inboxTagbox) {
      inboxTagbox.clearFilter();
      inboxTagbox.setOpen(true);
    }
    renderInboxFormTags();
    $("inboxForm").hidden = false;
    $("inboxList").hidden = true;
    syncInboxToolbar();
    $("inboxName").focus();
  }

  function openInboxEditForm(ib) {
    inboxMgmt.multi = false;
    inboxMgmt.selected.clear();
    inboxMgmt.mode = "form";
    inboxMgmt.editingId = ib.id;
    inboxFormTags = new Set(ib.tags || []);
    $("inboxFormTitle").textContent = "Edit inbox";
    $("inboxName").value = ib.name;
    const submit = $("inboxFormSubmit");
    submit.title = "Save changes";
    submit.setAttribute("aria-label", "Save changes");
    submit.innerHTML = ICONS.check;
    if (inboxTagbox) {
      inboxTagbox.clearFilter();
      inboxTagbox.setOpen(true);
    }
    renderInboxFormTags();
    $("inboxForm").hidden = false;
    $("inboxList").hidden = true;
    syncInboxToolbar();
    $("inboxName").focus();
  }

  function renderInboxList() {
    const root = $("inboxList");
    if (!root) return;
    if (inboxMgmt.mode === "form") {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    const rows = filteredInboxes();
    root.innerHTML = "";
    if (!inboxes.length) {
      root.innerHTML = emptyHtml(
        "No inboxes",
        centralTags.length
          ? "Create one and select tags from Central."
          : "Refresh on the reading desk to sync tags, then create an inbox."
      );
      syncInboxToolbar();
      return;
    }
    if (!rows.length) {
      root.innerHTML = emptyHtml("No matches", "Try a different search.");
      syncInboxToolbar();
      return;
    }
    for (const ib of rows) {
      const div = document.createElement("div");
      const selected = inboxMgmt.selected.has(ib.id);
      div.className =
        "item" +
        (inboxMgmt.multi ? " multi-on" : "") +
        (selected ? " selected" : "") +
        (inboxMgmt.editingId === ib.id ? " active" : "");
      const title = document.createElement("div");
      title.className = "item-title";
      title.textContent = ib.name;
      const meta = document.createElement("div");
      meta.className = "item-meta";
      const pills = document.createElement("div");
      pills.className = "pill-set readonly";
      renderPillSet(pills, {
        tags: ib.tags || [],
        toggleable: false,
        emptyHint: "No tags",
      });
      meta.appendChild(pills);
      const body = document.createElement("div");
      body.className = "item-body";
      body.appendChild(title);
      body.appendChild(meta);
      const trail = document.createElement("div");
      trail.className = "item-trail";
      if (inboxMgmt.multi) {
        const wrap = document.createElement("span");
        wrap.className = "row-check-wrap";
        const check = document.createElement("input");
        check.type = "checkbox";
        check.className = "row-check";
        check.checked = selected;
        check.setAttribute("aria-label", "Select " + ib.name);
        check.onchange = () => {
          if (check.checked) inboxMgmt.selected.add(ib.id);
          else inboxMgmt.selected.delete(ib.id);
          div.classList.toggle("selected", check.checked);
          syncInboxToolbar();
        };
        wrap.appendChild(check);
        trail.appendChild(wrap);
      } else {
        const actions = document.createElement("div");
        actions.className = "actions";
        actions.innerHTML =
          "<button type='button' data-act='edit' class='ghost icon-btn' title='Edit' aria-label='Edit'>" +
          ICONS.edit +
          "</button>" +
          "<button type='button' data-act='del' class='ghost icon-btn danger' title='Delete' aria-label='Delete'>" +
          ICONS.trash +
          "</button>";
        trail.appendChild(actions);
        const more = document.createElement("button");
        more.type = "button";
        more.className = "more icon-btn ghost";
        more.setAttribute("data-act", "more");
        more.setAttribute("aria-label", "Actions");
        more.setAttribute("title", "Actions");
        more.textContent = "⋯";
        trail.appendChild(more);
      }
      div.appendChild(body);
      div.appendChild(trail);
      if (!inboxMgmt.multi) wireItemMore(div);
      div.onclick = (ev) => {
        if (inboxMgmt.multi) {
          if (ev.target && ev.target.classList && ev.target.classList.contains("row-check")) return;
          const check = div.querySelector(".row-check");
          if (!check) return;
          check.checked = !check.checked;
          check.dispatchEvent(new Event("change"));
          return;
        }
        const actEl = ev.target && ev.target.closest && ev.target.closest("[data-act]");
        const act = actEl && actEl.getAttribute("data-act");
        if (act === "more") return;
        if (act === "edit") {
          ev.stopPropagation();
          openInboxEditForm(ib);
          return;
        }
        if (act === "del") {
          ev.stopPropagation();
          deleteInbox(ib);
          return;
        }
        setItemActionsOpen(div, true);
      };
      root.appendChild(div);
    }
    syncInboxToolbar();
  }

  async function loadInboxManagement() {
    const root = $("inboxList");
    if (!token) {
      closeInboxForm();
      root.hidden = false;
      root.innerHTML = emptyHtml(
        "Authenticate first",
        "Save or bootstrap a vault session token on Tokens.",
        ' <a href="#/tokens">Manage tokens</a>'
      );
      syncInboxToolbar();
      return;
    }
    if (inboxMgmt.mode !== "form") {
      closeInboxForm();
      showLoading(root);
    }
    try {
      await ensureInboxes();
      await loadCentralTags();
      fillInboxSelect();
      const valid = new Set(inboxes.map((i) => i.id));
      for (const id of [...inboxMgmt.selected]) {
        if (!valid.has(id)) inboxMgmt.selected.delete(id);
      }
      if (inboxMgmt.mode === "form" && inboxMgmt.editingId) {
        const ib = inboxes.find((i) => i.id === inboxMgmt.editingId);
        if (!ib) closeInboxForm();
        else {
          inboxFormTags = new Set(ib.tags || []);
          renderInboxFormTags();
        }
      } else if (inboxMgmt.mode === "form") {
        renderInboxFormTags();
      }
      renderInboxList();
    } catch (e) {
      root.hidden = false;
      root.innerHTML = '<div class="muted status err">' + esc(e.message || e) + "</div>";
    }
  }

  async function deleteInbox(ib) {
    if (!confirm('Delete inbox "' + ib.name + '"?')) return;
    await api("/inboxes/" + ib.id, { method: "DELETE" });
    if (localStorage.getItem(lastInboxKey) === ib.id) localStorage.removeItem(lastInboxKey);
    inboxMgmt.selected.delete(ib.id);
    closeInboxForm();
    await loadInboxManagement();
    await refreshSync();
  }

  async function deleteSelectedInboxes() {
    const ids = [...inboxMgmt.selected];
    if (!ids.length) return;
    if (!confirm("Delete " + ids.length + " inbox" + (ids.length === 1 ? "" : "es") + "?")) return;
    for (const id of ids) {
      await api("/inboxes/" + id, { method: "DELETE" });
      if (localStorage.getItem(lastInboxKey) === id) localStorage.removeItem(lastInboxKey);
    }
    inboxMgmt.selected.clear();
    await loadInboxManagement();
    await refreshSync();
  }

  $("inboxFormSubmit").onclick = async () => {
    const name = $("inboxName").value.trim();
    const tags = [...inboxFormTags];
    if (!name || !tags.length) return alert("Name and at least one tag required");
    if (inboxMgmt.editingId) {
      await api("/inboxes/" + inboxMgmt.editingId, {
        method: "PATCH",
        body: JSON.stringify({ name, tags }),
      });
    } else {
      await api("/inboxes", { method: "POST", body: JSON.stringify({ name, tags }) });
    }
    closeInboxForm();
    await loadInboxManagement();
    await refreshSync();
  };
  $("inboxFormCancel").onclick = () => {
    closeInboxForm();
    renderInboxList();
  };
  $("inboxCreateBtn").onclick = () => openInboxCreateForm();
  $("inboxMultiBtn").onclick = () => {
    if (inboxMgmt.mode === "form") return;
    inboxMgmt.multi = !inboxMgmt.multi;
    if (!inboxMgmt.multi) inboxMgmt.selected.clear();
    renderInboxList();
  };
  $("inboxSelectAllBtn").onclick = () => {
    if (!inboxMgmt.multi) return;
    const rows = filteredInboxes();
    const allSelected = rows.length && rows.every((ib) => inboxMgmt.selected.has(ib.id));
    if (allSelected) {
      for (const ib of rows) inboxMgmt.selected.delete(ib.id);
    } else {
      for (const ib of rows) inboxMgmt.selected.add(ib.id);
    }
    renderInboxList();
  };
  $("inboxDeleteBtn").onclick = () => deleteSelectedInboxes();
  $("inboxSearch").oninput = () => {
    inboxMgmt.query = $("inboxSearch").value;
    if (inboxMgmt.mode === "list") renderInboxList();
  };
  $("inboxSearchToggle").onclick = () => {
    inboxMgmt.multi = false;
    inboxMgmt.selected.clear();
    closeInboxForm();
    renderInboxList();
    const input = $("inboxSearch");
    if (input) input.focus();
  };

  function filteredTokens() {
    const q = tokenMgmt.query.trim().toLowerCase();
    if (!q) return cachedTokens.slice();
    return cachedTokens.filter((t) => {
      const name = String(t.name || "").toLowerCase();
      const prefix = String(t.prefix || "").toLowerCase();
      return name.includes(q) || prefix.includes(q);
    });
  }

  function syncTokenToolbar() {
    const formOpen = tokenMgmt.mode === "form";
    const multi = tokenMgmt.multi && !formOpen;
    const top = $("tokenMgmtTop");
    const toolbar = $("tokenToolbar");
    const multiBtn = $("tokenMultiBtn");
    const selectAll = $("tokenSelectAllBtn");
    const delBtn = $("tokenDeleteBtn");
    const searchToggle = $("tokenSearchToggle");
    const searchField = $("tokenSearchField");
    if (top) {
      top.classList.toggle("is-form", formOpen);
      top.classList.toggle("is-multi", multi);
    }
    if (toolbar) toolbar.classList.toggle("is-multi", multi);
    if (multiBtn) {
      multiBtn.setAttribute("aria-pressed", multi ? "true" : "false");
      multiBtn.disabled = formOpen;
    }
    if (selectAll) {
      selectAll.hidden = !multi;
      selectAll.disabled = !multi || !filteredTokens().length;
    }
    if (delBtn) {
      delBtn.hidden = !multi;
      delBtn.disabled = !multi || tokenMgmt.selected.size === 0;
    }
    const createBtn = $("tokenCreateBtn");
    if (createBtn) createBtn.disabled = formOpen;
    const compactSearch = formOpen || multi;
    if (searchField) searchField.hidden = compactSearch;
    if (searchToggle) searchToggle.hidden = !compactSearch;
  }

  function closeTokenForm() {
    tokenMgmt.mode = "list";
    const form = $("tokenForm");
    if (form) form.hidden = true;
    const list = $("tokenList");
    if (list) list.hidden = false;
    setMinted("");
    syncTokenToolbar();
  }

  function openTokenCreateForm() {
    tokenMgmt.multi = false;
    tokenMgmt.selected.clear();
    tokenMgmt.mode = "form";
    $("tokenName").value = "";
    setMinted("");
    $("tokenForm").hidden = false;
    $("tokenList").hidden = true;
    syncTokenToolbar();
    $("tokenName").focus();
  }

  function renderTokenList() {
    const root = $("tokenList");
    if (!root) return;
    if (tokenMgmt.mode === "form") {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    const rows = filteredTokens();
    root.innerHTML = "";
    if (!cachedTokens.length) {
      root.innerHTML = emptyHtml("No tokens", "Mint one to authenticate clients.");
      syncTokenToolbar();
      return;
    }
    if (!rows.length) {
      root.innerHTML = emptyHtml("No matches", "Try a different search.");
      syncTokenToolbar();
      return;
    }
    for (const t of rows) {
      const div = document.createElement("div");
      const selected = tokenMgmt.selected.has(t.id);
      const isMaster = isSessionToken(t);
      div.className =
        "item" +
        (tokenMgmt.multi ? " multi-on" : "") +
        (selected ? " selected" : "") +
        (isMaster ? " is-master" : "");
      const title = document.createElement("div");
      title.className = "item-title";
      if (isMaster) {
        const label = document.createElement("span");
        label.textContent = t.name;
        title.appendChild(label);
        const badge = document.createElement("span");
        badge.className = "badge master";
        badge.title = "Session token used by this UI";
        badge.innerHTML = ICONS.key + " Master";
        title.appendChild(badge);
      } else {
        title.textContent = t.name;
      }
      const meta = document.createElement("div");
      meta.className = "item-meta";
      meta.textContent = t.prefix + "…";
      const body = document.createElement("div");
      body.className = "item-body";
      body.appendChild(title);
      body.appendChild(meta);
      const trail = document.createElement("div");
      trail.className = "item-trail";
      if (tokenMgmt.multi) {
        const wrap = document.createElement("span");
        wrap.className = "row-check-wrap";
        const check = document.createElement("input");
        check.type = "checkbox";
        check.className = "row-check";
        check.checked = selected;
        check.setAttribute("aria-label", "Select " + t.name);
        check.onchange = () => {
          if (check.checked) tokenMgmt.selected.add(t.id);
          else tokenMgmt.selected.delete(t.id);
          div.classList.toggle("selected", check.checked);
          syncTokenToolbar();
        };
        wrap.appendChild(check);
        trail.appendChild(wrap);
      } else {
        const actions = document.createElement("div");
        actions.className = "actions";
        actions.innerHTML =
          "<button type='button' data-act='revoke' class='ghost icon-btn danger' title='Revoke' aria-label='Revoke'>" +
          ICONS.ban +
          "</button>";
        trail.appendChild(actions);
        const more = document.createElement("button");
        more.type = "button";
        more.className = "more icon-btn ghost";
        more.setAttribute("data-act", "more");
        more.setAttribute("aria-label", "Actions");
        more.setAttribute("title", "Actions");
        more.textContent = "⋯";
        trail.appendChild(more);
      }
      div.appendChild(body);
      div.appendChild(trail);
      if (!tokenMgmt.multi) wireItemMore(div);
      div.onclick = async (ev) => {
        if (tokenMgmt.multi) {
          if (ev.target && ev.target.classList && ev.target.classList.contains("row-check")) return;
          const check = div.querySelector(".row-check");
          if (!check) return;
          check.checked = !check.checked;
          check.dispatchEvent(new Event("change"));
          return;
        }
        const actEl = ev.target && ev.target.closest && ev.target.closest("[data-act]");
        const act = actEl && actEl.getAttribute("data-act");
        if (act === "more") return;
        if (act !== "revoke") {
          setItemActionsOpen(div, true);
          return;
        }
        ev.stopPropagation();
        if (!confirmRevokeTokens([t.id])) return;
        await revokeTokenIds([t.id]);
      };
      root.appendChild(div);
    }
    syncTokenToolbar();
  }

  async function revokeTokenIds(ids) {
    for (const id of ids) {
      const row = cachedTokens.find((t) => t.id === id);
      await api("/tokens/" + id, { method: "DELETE" });
      if (row && token.startsWith(row.prefix)) {
        token = "";
        $("token").value = "";
        localStorage.removeItem(lsKey);
      }
      tokenMgmt.selected.delete(id);
    }
    await checkBootstrap();
    await loadTokens();
    await refreshSync();
  }

  async function loadTokenManagement() {
    await checkBootstrap();
    const tokenInput = $("token");
    if (tokenInput && token && !tokenInput.value) tokenInput.value = token;
    await loadTokens();
  }

  async function loadTokens() {
    const root = $("tokenList");
    if (!root) return;
    if (!token) {
      closeTokenForm();
      cachedTokens = [];
      root.hidden = false;
      root.innerHTML = emptyHtml(
        "No active session",
        "Paste a saved ndv_ token above and Save, or Bootstrap if this vault has no tokens yet."
      );
      syncTokenToolbar();
      return;
    }
    if (tokenMgmt.mode !== "form") showLoading(root);
    try {
      const { tokens } = await api("/tokens");
      cachedTokens = (tokens || []).filter((t) => !t.revokedAt);
      const valid = new Set(cachedTokens.map((t) => t.id));
      for (const id of [...tokenMgmt.selected]) {
        if (!valid.has(id)) tokenMgmt.selected.delete(id);
      }
      renderTokenList();
    } catch (e) {
      root.hidden = false;
      root.innerHTML = '<div class="muted status err">' + esc(e.message || e) + "</div>";
    }
  }

  $("tokenCreateBtn").onclick = () => openTokenCreateForm();
  $("tokenFormCancel").onclick = () => {
    closeTokenForm();
    renderTokenList();
  };
  $("tokenMultiBtn").onclick = () => {
    if (tokenMgmt.mode === "form") return;
    tokenMgmt.multi = !tokenMgmt.multi;
    if (!tokenMgmt.multi) tokenMgmt.selected.clear();
    renderTokenList();
  };
  $("tokenSelectAllBtn").onclick = () => {
    if (!tokenMgmt.multi) return;
    const rows = filteredTokens();
    const allSelected = rows.length && rows.every((t) => tokenMgmt.selected.has(t.id));
    if (allSelected) {
      for (const t of rows) tokenMgmt.selected.delete(t.id);
    } else {
      for (const t of rows) tokenMgmt.selected.add(t.id);
    }
    renderTokenList();
  };
  $("tokenDeleteBtn").onclick = async () => {
    const ids = [...tokenMgmt.selected];
    if (!ids.length) return;
    if (!confirmRevokeTokens(ids)) return;
    await revokeTokenIds(ids);
  };
  $("tokenSearch").oninput = () => {
    tokenMgmt.query = $("tokenSearch").value;
    if (tokenMgmt.mode === "list") renderTokenList();
  };
  $("tokenSearchToggle").onclick = () => {
    tokenMgmt.multi = false;
    tokenMgmt.selected.clear();
    closeTokenForm();
    renderTokenList();
    const input = $("tokenSearch");
    if (input) input.focus();
  };

  $("saveToken").onclick = async () => {
    token = $("token").value.trim();
    localStorage.setItem(lsKey, token);
    setMinted("");
    await refreshSettings();
    if (route.view === "tokens") await loadTokens();
  };

  $("bootstrapBtn").onclick = async () => {
    try {
      const nameEl = $("tokenName");
      const name = (nameEl && nameEl.value.trim()) || "web";
      const res = await fetch("/v1/tokens/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data.error && data.error.message) || res.statusText);
      token = data.token;
      $("token").value = token;
      localStorage.setItem(lsKey, token);
      setMinted(data.token);
      await refreshSettings();
      if (route.view === "tokens") await loadTokens();
    } catch (e) {
      alert(e.message || e);
    }
  };

  $("mintToken").onclick = async () => {
    try {
      if (!token) {
        if ($("bootstrapBtn") && !$("bootstrapBtn").disabled) {
          return $("bootstrapBtn").click();
        }
        return alert("Save or bootstrap a vault session token above first.");
      }
      const name = $("tokenName").value.trim() || "web";
      const res = await api("/tokens", {
        method: "POST",
        body: JSON.stringify({
          name,
          scopes: ["read", "write:read_state", "write:inbox", "admin"],
        }),
      });
      setMinted(res.token);
      token = res.token;
      $("token").value = token;
      localStorage.setItem(lsKey, token);
      await loadTokens();
      // Keep form open so the one-time secret stays visible; Cancel returns to list.
      tokenMgmt.mode = "form";
      $("tokenForm").hidden = false;
      $("tokenList").hidden = true;
      syncTokenToolbar();
    } catch (e) {
      alert(e.message || e);
    }
  };

  async function refreshSettings() {
    await checkBootstrap();
    await refreshSync();
    if (!token) {
      fillInboxSelect();
      return;
    }
    await ensureInboxes();
    fillInboxSelect();
  }

  $("menuBtn").onclick = () => {
    if (route.view === "settings") closeSettings();
    else navigate({ view: "settings" });
  };
  $("closeSettings").onclick = () => closeSettings();
  $("settingsBackdrop").onclick = () => closeSettings();

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && route.view === "settings") {
      e.preventDefault();
      closeSettings();
    }
  });

  window.addEventListener("hashchange", () => applyRoute());
  window.addEventListener("resize", () => {
    if (route.view === "main") syncMobilePane();
  });

  applyRoute();
})();
