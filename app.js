(() => {
  "use strict";

  const GOOGLE_CLIENT_KEY = "classday.google-client-id";
  const state = {
    events: [],
    user: null,
    authMode: "signin",
    sessionGeneration: 0,
    month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    filter: "all",
    view: "month",
    googleClientId: localStorage.getItem(GOOGLE_CLIENT_KEY) || "",
    googleToken: "",
    canvasToken: "",
    canvasUrl: "",
    toastTimer: 0
  };

  const $ = (selector) => document.querySelector(selector);
  const calendarRegion = $("#calendar-region");
  const toast = $("#toast");
  const monthFormatter = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
  const shortDateFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  const fullDateFormatter = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });

  async function api(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers: {
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...options.headers
        }
      });
    } catch (error) {
      console.error("Could not reach the Classday server.", error);
      throw new Error("Could not reach the Classday server. Check your connection and try again.");
    }

    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The Classday server returned an invalid response.");
    }
    if (!response.ok) throw new Error(result.error || `Request failed with status ${response.status}.`);
    return result;
  }

  function showToast(message, isError = false) {
    toast.textContent = message;
    toast.classList.toggle("error", isError);
    toast.classList.add("visible");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3500);
  }

  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function parseDueDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function activeEvents() {
    return state.events.filter((event) => state.filter === "all" || event.source === state.filter);
  }

  function showAuthFeedback(message, isError = false) {
    const feedback = $("#auth-feedback");
    feedback.textContent = message;
    feedback.classList.toggle("error", isError);
    feedback.hidden = !message;
  }

  function showAuthScreen() {
    $("#auth-screen").hidden = false;
    $("#app-shell").hidden = true;
  }

  function showCalendar() {
    $("#auth-screen").hidden = true;
    $("#app-shell").hidden = false;
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const isSignup = mode === "signup";
    $("#auth-eyebrow").textContent = "YOUR SCHOOL, IN SYNC";
    $("#auth-title").innerHTML = `${isSignup ? "Make it official" : "Welcome back"}<span class="heading-period">.</span>`;
    $("#auth-subtitle").textContent = isSignup
      ? "Create your account and keep all your class deadlines together."
      : "Sign in to pick up right where you left off.";
    $("#auth-submit").innerHTML = `${isSignup ? "Create account" : "Sign in"} <span>→</span>`;
    $("#auth-password").autocomplete = isSignup ? "new-password" : "current-password";
    $("#forgot-password").hidden = isSignup;
    $("#auth-switch-copy").textContent = isSignup ? "Already have an account?" : "New to Classday?";
    $("#auth-switch").textContent = isSignup ? "Sign in" : "Create an account";
    showAuthFeedback("");
  }

  async function loadCloudEvents() {
    const { events } = await api("/api/assignments");
    if (!Array.isArray(events)) throw new Error("The server returned an invalid calendar.");
    return events;
  }

  async function handleSession(user) {
    const generation = ++state.sessionGeneration;
    if (!user) {
      state.user = null;
      state.events = [];
      state.googleToken = "";
      state.canvasToken = "";
      state.canvasUrl = "";
      $("#auth-sign-out").hidden = true;
      $("#auth-form").reset();
      setAuthMode("signin");
      render();
      showAuthScreen();
      return;
    }

    state.user = user;
    state.events = [];
    showCalendar();
    render();
    $("#profile-email").textContent = user.email || "My calendar";
    $("#account-avatar").textContent = (user.email || "S").slice(0, 1).toUpperCase();
    $("#auth-sign-out").hidden = false;

    try {
      const events = await loadCloudEvents();
      if (generation !== state.sessionGeneration) return;
      state.events = events;
      render();
    } catch (error) {
      if (generation !== state.sessionGeneration) return;
      state.user = null;
      state.events = [];
      $("#auth-sign-out").hidden = true;
      $("#auth-form").reset();
      setAuthMode("signin");
      showAuthScreen();
      showAuthFeedback(error.message, true);
    }
  }

  async function persistEvents(events, { replaceSource = "" } = {}) {
    if (!state.user) throw new Error("Sign in to save your calendar.");
    const result = await api("/api/assignments", {
      method: "PUT",
      body: JSON.stringify({ events, replaceSource })
    });
    state.events = result.events;
    render();
  }

  function render() {
    $("#month-title").textContent = monthFormatter.format(state.month);
    $("#view-label").textContent = state.view === "agenda" ? "Upcoming" : "Calendar";
    $("#page-title").innerHTML = `${state.view === "agenda" ? "Upcoming" : "Your calendar"}<span class="heading-period">.</span>`;
    $("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase();
    const visibleEvents = activeEvents();
    const monthEvents = visibleEvents.filter((event) => {
      const due = parseDueDate(event.dueDate);
      return due && due.getFullYear() === state.month.getFullYear() && due.getMonth() === state.month.getMonth();
    });
    $("#event-count").textContent = `${monthEvents.length} ${monthEvents.length === 1 ? "due" : "due"}`;
    $("#upcoming-count").textContent = String(visibleEvents.filter(isUpcoming).length);
    calendarRegion.innerHTML = state.view === "agenda" ? renderAgenda(visibleEvents) : renderMonth(visibleEvents);
    renderUpcoming(visibleEvents);
    $("#google-indicator").classList.toggle("connected", Boolean(state.googleToken));
    $("#canvas-indicator").classList.toggle("connected", Boolean(state.canvasToken));
    $("#google-connect-label").textContent = state.googleToken ? "Connected · Sync now" : "Connect with your Google account";
    $("#canvas-connect-label").textContent = state.canvasToken ? "Connected · Sync now" : "Connect with your college Canvas";
  }

  function isUpcoming(event) {
    const due = parseDueDate(event.dueDate);
    if (!due) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return due >= today;
  }

  function eventClass(event) {
    return event.source === "Google Classroom" ? "google" : event.source === "Canvas" ? "canvas" : "personal";
  }

  function eventIcon(event) {
    return event.source === "Google Classroom" ? "G" : event.source === "Canvas" ? "C" : "✳";
  }

  function renderMonth(events) {
    const first = new Date(state.month.getFullYear(), state.month.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    let markup = `<div class="calendar-grid">${weekdays.map((day) => `<div class="weekday">${day}</div>`).join("")}`;
    for (let index = 0; index < 42; index += 1) {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      const key = localDateKey(date);
      const dayEvents = events.filter((event) => event.dueDate === key).sort((a, b) => a.title.localeCompare(b.title));
      const classes = ["day-cell"];
      if (date.getMonth() !== state.month.getMonth()) classes.push("outside-month");
      if (key === localDateKey(new Date())) classes.push("is-today");
      markup += `<div class="${classes.join(" ")}"><span class="day-number">${date.getDate()}</span>`;
      dayEvents.slice(0, 3).forEach((event) => {
        markup += `<button class="event-chip ${eventClass(event)}" title="${escapeHtml(event.title)} · ${escapeHtml(event.course || event.source)}" data-event-id="${escapeHtml(event.id)}">${escapeHtml(event.title)}</button>`;
      });
      if (dayEvents.length > 3) markup += `<div class="more-events">+${dayEvents.length - 3} more</div>`;
      markup += "</div>";
    }
    return `${markup}</div>`;
  }

  function renderAgenda(events) {
    const sorted = events.filter(isUpcoming).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
    if (!sorted.length) return emptyState("Nothing on the horizon", "Connect a classroom or add an assignment to get started.");
    const groups = new Map();
    sorted.forEach((event) => {
      if (!groups.has(event.dueDate)) groups.set(event.dueDate, []);
      groups.get(event.dueDate).push(event);
    });
    const rows = [...groups.entries()].slice(0, 30).map(([date, items]) => {
      const day = parseDueDate(`${date}T12:00:00`);
      return `<div class="agenda-day"><div class="agenda-date">${fullDateFormatter.format(day)}</div><div class="agenda-events">${items.map((event) =>
        `<div class="agenda-event ${eventClass(event)}"><span>${escapeHtml(event.title)}</span><span class="agenda-course">${escapeHtml(event.course || event.source)}</span></div>`
      ).join("")}</div></div>`;
    }).join("");
    return `<div class="agenda-list">${rows}</div>`;
  }

  function emptyState(title, message) {
    return `<div class="empty-calendar"><div class="empty-icon">✳</div><strong>${title}</strong><p>${message}</p></div>`;
  }

  function renderUpcoming(events) {
    const upcoming = events.filter(isUpcoming).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title)).slice(0, 3);
    if (!upcoming.length) {
      $("#upcoming-list").innerHTML = '<div class="empty-upcoming">Nothing due soon. Connect a classroom or add an assignment to get started.</div>';
      return;
    }
    $("#upcoming-list").innerHTML = upcoming.map((event) => {
      const date = parseDueDate(`${event.dueDate}T12:00:00`);
      const day = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
      const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
      return `<article class="upcoming-card"><div class="date-tile"><span>${month}</span><span>${day}</span></div><div class="upcoming-copy"><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(event.course || event.source)} · ${shortDateFormatter.format(date)}</span></div><span class="source-dot ${eventClass(event)}">${eventIcon(event)}</span></article>`;
    }).join("");
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function openDialog(dialog) {
    if (!dialog.open) dialog.showModal();
  }

  function setSyncStatus(status, label) {
    const element = $("#sync-status");
    element.classList.remove("syncing", "synced");
    if (status) element.classList.add(status);
    $("#sync-label").textContent = label;
  }

  function normalizeEvent(event) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(event.dueDate)) return event;
    const date = parseDueDate(event.dueDate);
    return date ? { ...event, dueDate: localDateKey(date) } : event;
  }

  async function mergeEvents(source, incoming) {
    await persistEvents(incoming.map(normalizeEvent), { replaceSource: source });
  }

  async function fetchGooglePages(url, token) {
    const results = [];
    let next = url;
    while (next) {
      const response = await fetch(next, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Google Classroom returned ${response.status}: ${detail.slice(0, 240)}`);
      }
      const body = await response.json();
      results.push(...(body.courses || body.courseWork || []));
      next = body.nextPageToken ? `${url}${url.includes("?") ? "&" : "?"}pageToken=${encodeURIComponent(body.nextPageToken)}` : "";
    }
    return results;
  }

  async function syncGoogle(token) {
    const courses = await fetchGooglePages("https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=100", token);
    const courseEvents = await Promise.all(courses.map(async (course) => {
      const work = await fetchGooglePages(`https://classroom.googleapis.com/v1/courses/${encodeURIComponent(course.id)}/courseWork?pageSize=100`, token);
      return work.filter((item) => item.dueDate).map((item) => ({
        id: `google:${course.id}:${item.id}`,
        source: "Google Classroom",
        title: item.title || "Untitled assignment",
        course: course.name || "Google Classroom",
        dueDate: `${item.dueDate.year}-${String(item.dueDate.month).padStart(2, "0")}-${String(item.dueDate.day).padStart(2, "0")}`
      }));
    }));
    const imported = courseEvents.flat();
    state.googleToken = token;
    await mergeEvents("Google Classroom", imported);
    return imported.length;
  }

  async function fetchCanvasPages(url, token) {
    const results = [];
    let next = url;
    while (next) {
      const response = await fetch(next, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Canvas returned ${response.status}: ${detail.slice(0, 240)}`);
      }
      const body = await response.json();
      if (!Array.isArray(body)) throw new Error("Canvas returned an unexpected response.");
      results.push(...body);
      const link = response.headers.get("Link") || "";
      const nextLink = link.split(",").map((part) => part.match(/<([^>]+)>;\s*rel="next"/)).find(Boolean);
      next = nextLink ? nextLink[1] : "";
    }
    return results;
  }

  async function syncCanvas(baseUrl, token) {
    const courses = await fetchCanvasPages(`${baseUrl}/api/v1/courses?enrollment_state=active&per_page=100`, token);
    const courseEvents = await Promise.all(courses.map(async (course) => {
      const assignments = await fetchCanvasPages(`${baseUrl}/api/v1/courses/${encodeURIComponent(course.id)}/assignments?per_page=100`, token);
      return assignments.filter((item) => item.due_at).map((item) => ({
        id: `canvas:${course.id}:${item.id}`,
        source: "Canvas",
        title: item.name || "Untitled assignment",
        course: course.name || "Canvas",
        dueDate: item.due_at
      }));
    }));
    const imported = courseEvents.flat();
    state.canvasToken = token;
    state.canvasUrl = baseUrl;
    await mergeEvents("Canvas", imported);
    return imported.length;
  }

  async function runSync(provider) {
    setSyncStatus("syncing", "Syncing classes…");
    try {
      const count = provider === "google"
        ? await syncGoogle(state.googleToken)
        : await syncCanvas(state.canvasUrl, state.canvasToken);
      setSyncStatus("synced", `Synced just now · ${count} assignment${count === 1 ? "" : "s"}`);
      showToast(`${provider === "google" ? "Google Classroom" : "Canvas"} synced: ${count} assignment${count === 1 ? "" : "s"} found.`);
    } catch (error) {
      console.error(`Could not sync ${provider}.`, error);
      setSyncStatus("", "Sync failed");
      showToast(error.message || "Sync failed. Check your connection settings.", true);
    }
  }

  async function loadGoogleIdentity() {
    if (window.google?.accounts?.oauth2) return;
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Could not load Google sign-in. Check your internet connection."));
      document.head.appendChild(script);
    });
  }

  async function requestGoogleToken(scope, prompt = "") {
    await loadGoogleIdentity();
    return new Promise((resolve, reject) => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: state.googleClientId,
        scope,
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(new Error(response.error_description || response.error || "Google sign-in was not completed."));
            return;
          }
          resolve(response.access_token);
        },
        error_callback: (error) => reject(new Error(error.message || "Google sign-in was not completed."))
      });
      client.requestAccessToken({ prompt });
    });
  }

  async function connectGoogle() {
    try {
      state.googleToken = await requestGoogleToken("https://www.googleapis.com/auth/classroom.courses.readonly https://www.googleapis.com/auth/classroom.coursework.me.readonly https://www.googleapis.com/auth/classroom.coursework.students.readonly");
      await runSync("google");
    } catch (error) {
      console.error("Could not start Google sign-in.", error);
      showToast(error.message || "Could not start Google sign-in.", true);
    }
  }

  async function initializeAuth() {
    setAuthMode("signin");
    showAuthScreen();
    try {
      const { user } = await api("/api/session");
      await handleSession(user);
    } catch (error) {
      console.error("Could not restore the sign-in session.", error);
      showAuthFeedback(error.message || "Could not restore your sign-in.", true);
    }
  }

  async function signOut() {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      await handleSession(null);
    } catch (error) {
      console.error("Could not sign out.", error);
      showToast(error.message || "Could not sign out.", true);
    }
  }

  $("#auth-switch").addEventListener("click", () => {
    setAuthMode(state.authMode === "signin" ? "signup" : "signin");
  });
  $("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("#auth-submit");
    button.disabled = true;
    showAuthFeedback("");
    try {
      const email = $("#auth-email").value.trim();
      const password = $("#auth-password").value;
      const action = state.authMode === "signup" ? "signup" : "login";
      const { user } = await api(`/api/auth/${action}`, {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      await handleSession(user);
      if (action === "signup" && state.user) showToast("Your account is ready.");
    } catch (error) {
      console.error("Account sign-in failed.", error);
      showAuthFeedback(error.message || "Could not complete sign-in.", true);
    } finally {
      button.disabled = false;
    }
  });
  $("#forgot-password").addEventListener("click", () => {
    showAuthFeedback("Password reset email is not set up for this free account service. Store your password safely; forgotten passwords cannot be recovered.", true);
  });
  $("#sign-out").addEventListener("click", () => { void signOut(); });
  $("#auth-sign-out").addEventListener("click", () => { void signOut(); });

  $("#previous-month").addEventListener("click", () => { state.month.setMonth(state.month.getMonth() - 1); render(); });
  $("#next-month").addEventListener("click", () => { state.month.setMonth(state.month.getMonth() + 1); render(); });
  $("#today-button").addEventListener("click", () => { state.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); render(); });
  $("#month-view").addEventListener("click", () => { state.view = "month"; $("#month-view").classList.add("selected"); $("#agenda-view").classList.remove("selected"); render(); });
  $("#agenda-view").addEventListener("click", () => { state.view = "agenda"; $("#agenda-view").classList.add("selected"); $("#month-view").classList.remove("selected"); render(); });
  $("#calendar-nav").addEventListener("click", () => { state.view = "month"; $("#month-view").classList.add("selected"); $("#agenda-view").classList.remove("selected"); render(); });
  $("#upcoming-nav").addEventListener("click", () => { state.view = "agenda"; $("#agenda-view").classList.add("selected"); $("#month-view").classList.remove("selected"); render(); });
  $("#see-all").addEventListener("click", () => $("#upcoming-nav").click());
  document.querySelectorAll(".source-row").forEach((button) => button.addEventListener("click", () => {
    state.filter = state.filter === button.dataset.filter ? "all" : button.dataset.filter;
    document.querySelectorAll(".source-row").forEach((row) => row.classList.toggle("active", row.dataset.filter === state.filter));
    render();
  }));
  $("#connect-button").addEventListener("click", () => openDialog($("#connect-dialog")));
  $("#manage-sources").addEventListener("click", () => openDialog($("#connect-dialog")));
  $("#tip-connect").addEventListener("click", () => openDialog($("#connect-dialog")));
  $("#google-connect").addEventListener("click", () => {
    $("#connect-dialog").close();
    $("#google-client-id").value = state.googleClientId;
    openDialog($("#google-dialog"));
  });
  $("#canvas-connect").addEventListener("click", () => {
    $("#connect-dialog").close();
    $("#canvas-url").value = state.canvasUrl;
    openDialog($("#canvas-dialog"));
  });
  $("#google-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const clientId = $("#google-client-id").value.trim();
    if (!clientId) return;
    state.googleClientId = clientId;
    localStorage.setItem(GOOGLE_CLIENT_KEY, clientId);
    $("#google-dialog").close();
    connectGoogle();
  });
  $("#canvas-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const rawUrl = $("#canvas-url").value.trim();
    const token = $("#canvas-token").value.trim();
    let parsed;
    try { parsed = new URL(rawUrl); } catch { showToast("Enter a valid Canvas URL.", true); return; }
    if (!["https:", "http:"].includes(parsed.protocol)) { showToast("Canvas URL must use HTTPS.", true); return; }
    if (parsed.protocol !== "https:" && location.protocol === "https:") { showToast("Canvas URL must use HTTPS on this page.", true); return; }
    const baseUrl = parsed.origin;
    $("#canvas-dialog").close();
    $("#canvas-token").value = "";
    setSyncStatus("syncing", "Connecting to Canvas…");
    try {
      const count = await syncCanvas(baseUrl, token);
      setSyncStatus("synced", `Synced just now · ${count} assignment${count === 1 ? "" : "s"}`);
      showToast(`Canvas synced: ${count} assignment${count === 1 ? "" : "s"} found.`);
    } catch (error) {
      state.canvasToken = "";
      state.canvasUrl = "";
      console.error("Could not connect to Canvas.", error);
      setSyncStatus("", "Sync failed");
      showToast(error.message || "Canvas connection failed.", true);
    }
  });
  $("#sync-all").addEventListener("click", async () => {
    const connected = [];
    if (state.googleToken) connected.push("google");
    if (state.canvasToken) connected.push("canvas");
    if (!connected.length) { openDialog($("#connect-dialog")); return; }
    for (const provider of connected) await runSync(provider);
  });
  $("#add-assignment").addEventListener("click", () => {
    $("#assignment-date").value = localDateKey(new Date());
    openDialog($("#assignment-dialog"));
    $("#assignment-title").focus();
  });
  $("#assignment-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = $("#assignment-title").value.trim();
    if (!title) return;
    const assignment = {
      id: `personal:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      source: "Personal",
      title,
      course: $("#assignment-course").value.trim() || "Personal",
      dueDate: $("#assignment-date").value
    };
    const submit = $("#assignment-form").querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await persistEvents([assignment]);
    } catch (error) {
      console.error("Could not add the assignment.", error);
      showToast(error.message || "Could not save this assignment.", true);
      return;
    } finally {
      submit.disabled = false;
    }
    $("#assignment-dialog").close();
    $("#assignment-form").reset();
    showToast("Assignment added to your calendar.");
  });
  calendarRegion.addEventListener("click", (event) => {
    const button = event.target.closest("[data-event-id]");
    if (!button) return;
    const assignment = state.events.find((item) => item.id === button.dataset.eventId);
    if (assignment) showToast(`${assignment.title} · ${assignment.course || assignment.source}`);
  });

  render();
  void initializeAuth();
})();
