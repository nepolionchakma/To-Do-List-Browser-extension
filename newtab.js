(() => {
  const STORAGE_KEY = "todo_data";
  const BG_KEY = "todo_bg";

  const state = {
    categories: [],
    tasks: [],
    history: [],
    currentCategory: null,
    theme: "light",
    countdowns: [],
    bookmarks: [],
    _bgIdx: 0,
    _ready: false,
  };

  function storageGet(keys) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, resolve);
      } catch (e) {
        resolve({});
      }
    });
  }

  function storageSet(data) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(data, resolve);
      } catch (e) {
        resolve();
      }
    });
  }

  async function loadState() {
    try {
      const saved = await storageGet(STORAGE_KEY);
      if (saved && saved[STORAGE_KEY]) {
        Object.assign(state, saved[STORAGE_KEY]);
      }
    } catch (e) {
      console.error("Load error:", e);
    }
    if (!state.categories.length) {
      state.categories.push({ id: "default", name: "General" });
      state.currentCategory = "default";
    }
    if (state.countdown) {
      if (typeof state.countdown.target === "string")
        state.countdown.target = new Date(state.countdown.target).getTime();
      state.countdowns = [state.countdown];
      state.countdown = undefined;
    }
    if (!Array.isArray(state.countdowns)) state.countdowns = [];
    state.countdowns.forEach((c) => {
      if (typeof c.target === "string") c.target = new Date(c.target).getTime();
    });
    state._ready = true;
  }

  async function saveState() {
    try {
      await storageSet({
        [STORAGE_KEY]: {
          categories: state.categories,
          tasks: state.tasks,
          history: state.history,
          currentCategory: state.currentCategory,
          theme: state.theme,
          countdowns: state.countdowns,
          bookmarks: state.bookmarks,
        },
      });
    } catch (e) {
      console.error("Save error:", e);
    }
  }

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function formatAMPM(d) {
    let h = d.getHours();
    const m = d.getMinutes();
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${h}:${String(m).padStart(2, "0")} ${ampm}`;
  }

  function formatDateNumeric(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
  }

  function formatTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const now = new Date();
    const timeStr = formatAMPM(d);
    const dateStr = formatDateNumeric(d);
    if (d.toDateString() === now.toDateString()) return `${timeStr}`;
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString())
      return `Yesterday ${timeStr}`;
    return `${dateStr} ${timeStr}`;
  }

  function formatDateFull() {
    const d = new Date();
    const opts = {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    };
    return d.toLocaleDateString("en-US", opts);
  }

  function formatTimeFull() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const ampm = d.getHours() >= 12 ? "PM" : "AM";
    let h = d.getHours() % 12 || 12;
    return `${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
  }

  function getFilteredTasks() {
    let tasks = state.tasks.filter((t) => !t.completed);
    const catId = state.currentCategory;
    if (catId) tasks = tasks.filter((t) => t.categoryId === catId);
    const q = document.getElementById("searchInput").value.toLowerCase().trim();
    if (q) tasks = tasks.filter((t) => t.title.toLowerCase().includes(q));
    return tasks;
  }

  function getCompletedTasks() {
    let tasks = state.tasks.filter((t) => t.completed);
    const catId = state.currentCategory;
    if (catId) tasks = tasks.filter((t) => t.categoryId === catId);
    const q = document.getElementById("searchInput").value.toLowerCase().trim();
    if (q) tasks = tasks.filter((t) => t.title.toLowerCase().includes(q));
    return tasks;
  }

  function renderDateTime() {
    document.getElementById("date-display").textContent = formatDateFull();
    document.getElementById("time-display").textContent = formatTimeFull();
  }

  function renderCategories() {
    const container = document.getElementById("categories-list");
    container.innerHTML = state.categories
      .map(
        (c) => `
      <div class="category-pill ${state.currentCategory === c.id ? "active" : ""}" data-id="${c.id}">
        <span class="cat-name">${esc(c.name)}</span>
        ${c.id !== "default" ? `<button class="cat-delete" data-id="${c.id}">&times;</button>` : ""}
      </div>
    `,
      )
      .join("");
  }

  function renderTasks() {
    const tasks = getFilteredTasks();
    const container = document.getElementById("taskList");
    const empty = document.getElementById("emptyState");

    if (!tasks.length) {
      container.innerHTML = "";
      empty.style.display = "block";
    } else {
      empty.style.display = "none";
      container.innerHTML = tasks
        .map(
          (t, i) => `
        <li class="task-item" data-id="${t.id}">
          <input type="checkbox" class="task-checkbox" data-id="${t.id}" />
          <span class="task-text">${esc(t.title)}</span>
          <span class="task-time">${formatTime(t.createdAt)}</span>
          <span class="h-date">,</span>
          <span class="task-time">${formatDateNumeric(new Date(t.createdAt))}</span>
          <button class="task-edit" data-id="${t.id}" title="Edit">&#9998;</button>
          <div class="task-arrows">
            <button class="move-up" data-id="${t.id}" ${i === 0 ? "disabled" : ""}>&#9650;</button>
            <button class="move-down" data-id="${t.id}" ${i === tasks.length - 1 ? "disabled" : ""}>&#9660;</button>
          </div>
          <button class="task-delete" data-id="${t.id}">&times;</button>
        </li>
      `,
        )
        .join("");
    }

    renderCompleted();
  }

  function renderCompleted() {
    const tasks = getCompletedTasks();
    const container = document.getElementById("completedList");
    const count = document.getElementById("completed-count");
    count.textContent = tasks.length;

    if (!tasks.length) {
      container.innerHTML = "";
      return;
    }

    container.innerHTML = tasks
      .map(
        (t) => `
      <li class="task-item completed" data-id="${t.id}">
        <input type="checkbox" class="task-checkbox" data-id="${t.id}" checked />
        <span class="task-text">${esc(t.title)}</span>
        <span class="task-time">${formatTime(t.createdAt)}</span>
        <span class="h-date">,</span>
        <span class="task-time">${formatDateNumeric(new Date(t.createdAt))}</span>
        <button class="task-delete" data-id="${t.id}">&times;</button>
      </li>
    `,
      )
      .join("");
  }

  let _cdEditingId = null;

  function computeCd(ts) {
    const diff = ts - Date.now();
    if (diff <= 0) return { expired: true };
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return { days, hours, minutes, seconds, expired: false };
  }

  function formatCdTime(cd) {
    if (!cd || cd.expired) return "Expired";
    const p = [];
    if (cd.days > 0) p.push(`${cd.days}d`);
    p.push(`${cd.hours}h ${cd.minutes}m ${cd.seconds}s`);
    return p.join(" ");
  }

  let _bmEditingId = null;

  function renderBookmarks() {
    const container = document.getElementById("bookmarks-list");
    if (!state.bookmarks.length) {
      container.innerHTML = "";
      return;
    }
    container.innerHTML = state.bookmarks
      .map((b) => {
        const domain = (() => {
          try {
            return new URL(b.url).hostname;
          } catch {
            return "";
          }
        })();
        const title = b.title || b.url;
        return `<div class="bookmark-icon" data-id="${b.id}" title="${esc(title)}">
        <img src="https://www.google.com/s2/favicons?domain=${domain}&sz=32" width="20" height="20" alt="" loading="lazy" />
        <div class="bm-actions">
          <button class="bm-edit" data-id="${b.id}">&#9998;</button>
          <button class="bm-delete" data-id="${b.id}">&times;</button>
        </div>
      </div>`;
      })
      .join("");
  }

  function openBmModal(id) {
    _bmEditingId = id;
    const bm = id ? state.bookmarks.find((b) => b.id === id) : null;
    document.getElementById("bm-title").value = bm?.title || "";
    document.getElementById("bm-url").value = bm?.url || "";
    document.getElementById("bm-delete-btn").style.display = bm
      ? "block"
      : "none";
    document.getElementById("bm-modal-title").textContent = bm
      ? "Edit Link"
      : "Add Link";
    document.getElementById("bm-modal").classList.remove("hidden");
  }

  function saveBm() {
    const title = document.getElementById("bm-title").value.trim();
    const url = document.getElementById("bm-url").value.trim();
    if (!url) return;
    try {
      new URL(url);
    } catch {
      alert("Invalid URL");
      return;
    }
    if (_bmEditingId) {
      const bm = state.bookmarks.find((b) => b.id === _bmEditingId);
      if (bm) {
        bm.title = title;
        bm.url = url;
      }
    } else {
      state.bookmarks.push({ id: generateId(), title, url });
    }
    _bmEditingId = null;
    saveState();
    document.getElementById("bm-modal").classList.add("hidden");
    renderBookmarks();
  }

  function deleteBm(id) {
    state.bookmarks = state.bookmarks.filter((b) => b.id !== id);
    _bmEditingId = null;
    saveState();
    document.getElementById("bm-modal").classList.add("hidden");
    renderBookmarks();
  }

  function renderCountdowns() {
    const container = document.getElementById("countdowns-list");
    if (!state.countdowns.length) {
      container.innerHTML = "";
      return;
    }
    container.innerHTML = state.countdowns
      .map((c) => {
        const r = computeCd(c.target);
        const cls =
          r && r.expired ? "countdown-card expired" : "countdown-card";
        const timeStr = formatCdTime(r);
        const label = c.title ? `${esc(c.title)}` : "Countdown";
        return `<div class="${cls}" data-id="${c.id}">
        <span class="cd-label">${label}</span>
        <span class="cd-sep">—</span>
        <span class="cd-time">${timeStr}</span>
        <button class="cd-delete" data-id="${c.id}">&times;</button>
      </div>`;
      })
      .join("");
  }

  function tsToLocalStr(ts) {
    if (ts == null) return "";
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function openCdModal(id) {
    _cdEditingId = id;
    const cd = id ? state.countdowns.find((c) => c.id === id) : null;
    document.getElementById("cd-title").value = cd?.title || "";
    document.getElementById("cd-datetime").value = tsToLocalStr(cd?.target);
    document.getElementById("cd-delete-btn").style.display = cd
      ? "block"
      : "none";
    document.getElementById("cd-modal-title").textContent = cd
      ? "Edit Countdown"
      : "New Countdown";
    document.getElementById("cd-modal").classList.remove("hidden");
  }

  function saveCd() {
    const title = document.getElementById("cd-title").value.trim();
    const raw = document.getElementById("cd-datetime").value;
    if (!raw) return;
    const target = new Date(raw).getTime();
    if (_cdEditingId) {
      const cd = state.countdowns.find((c) => c.id === _cdEditingId);
      if (cd) {
        cd.title = title;
        cd.target = target;
      }
    } else {
      state.countdowns.push({ id: generateId(), title, target });
    }
    _cdEditingId = null;
    saveState();
    document.getElementById("cd-modal").classList.add("hidden");
    renderCountdowns();
  }

  function deleteCd(id) {
    state.countdowns = state.countdowns.filter((c) => c.id !== id);
    _cdEditingId = null;
    saveState();
    document.getElementById("cd-modal").classList.add("hidden");
    renderCountdowns();
  }

  function esc(str) {
    if (!str) return "";
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  function addTask() {
    const input = document.getElementById("taskInput");
    const title = input.value.trim();
    if (!title) return;

    const catId = state.currentCategory || "default";

    state.tasks.push({
      id: generateId(),
      title,
      categoryId: catId,
      completed: false,
      createdAt: new Date().toISOString(),
    });

    input.value = "";
    saveState();
    renderTasks();
    input.focus();
  }

  function editTask(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const newTitle = prompt("Edit task:", task.title);
    if (newTitle && newTitle.trim()) {
      task.title = newTitle.trim();
      saveState();
      renderTasks();
    }
  }

  function toggleTask(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    task.completed = !task.completed;

    if (task.completed) {
      state.history.push({
        id: generateId(),
        title: task.title,
        completedAt: new Date().toISOString(),
      });
    }

    saveState();
    renderTasks();
  }

  function deleteTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    saveState();
    renderTasks();
  }

  function moveUp(id) {
    const tasks = getFilteredTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx <= 0) return;
    const realIdx = state.tasks.findIndex((t) => t.id === id);
    const swapIdx = state.tasks.findIndex((t) => t.id === tasks[idx - 1].id);
    [state.tasks[realIdx], state.tasks[swapIdx]] = [
      state.tasks[swapIdx],
      state.tasks[realIdx],
    ];
    saveState();
    renderTasks();
  }

  function moveDown(id) {
    const tasks = getFilteredTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1 || idx >= tasks.length - 1) return;
    const realIdx = state.tasks.findIndex((t) => t.id === id);
    const swapIdx = state.tasks.findIndex((t) => t.id === tasks[idx + 1].id);
    [state.tasks[realIdx], state.tasks[swapIdx]] = [
      state.tasks[swapIdx],
      state.tasks[realIdx],
    ];
    saveState();
    renderTasks();
  }

  function addCategory() {
    const name = prompt("Category name:");
    if (!name || !name.trim()) return;
    const id = generateId();
    state.categories.push({ id, name: name.trim() });
    state.currentCategory = id;
    saveState();
    renderCategories();
    renderTasks();
  }

  function deleteCategory(id) {
    if (id === "default") return;
    if (!confirm(`Delete category and its tasks?`)) return;
    state.tasks = state.tasks.filter((t) => t.categoryId !== id);
    state.categories = state.categories.filter((c) => c.id !== id);
    if (state.currentCategory === id) state.currentCategory = "default";
    saveState();
    renderCategories();
    renderTasks();
  }

  function toggleTheme() {
    state.theme = state.theme === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    saveState();
  }

  async function setRandomBackground() {
    try {
      const saved = await storageGet(BG_KEY);
      if (saved && saved[BG_KEY] !== undefined) state._bgIdx = saved[BG_KEY];
    } catch (e) {}
    const idx = state._bgIdx || 0;
    const url = `https://picsum.photos/1920/1080?random=${idx}`;
    document.getElementById("app").style.backgroundImage = `url(${url})`;
    state._bgIdx = (idx + 1) % 200;
    try {
      await storageSet({ [BG_KEY]: state._bgIdx });
    } catch (e) {}
  }

  function openHistory() {
    const container = document.getElementById("historyList");
    const empty = document.getElementById("emptyHistory");
    if (!state.history.length) {
      container.innerHTML = "";
      empty.style.display = "block";
    } else {
      empty.style.display = "none";
      container.innerHTML = state.history
        .slice()
        .reverse()
        .map(
          (h) => `
        <li>
          <span>${esc(h.title)}</span>
          <div>
            <span class="h-date">${formatTime(h.completedAt)}</span>
            <span class="h-date">,</span>
            <span class="task-time">${formatDateNumeric(new Date(h.completedAt))}</span>
          </div>

        </li>
      `,
        )
        .join("");
    }
    document.getElementById("history-modal").classList.remove("hidden");
  }

  function toggleCompletedVisibility() {
    const list = document.getElementById("completedList");
    const btn = document.getElementById("toggleCompletedBtn");
    list.classList.toggle("hidden");
    btn.classList.toggle("collapsed");
  }

  async function init() {
    await loadState();

    document.documentElement.setAttribute("data-theme", state.theme);

    await setRandomBackground();

    renderDateTime();
    setInterval(renderDateTime, 1000);

    renderCategories();
    renderBookmarks();
    renderCountdowns();
    setInterval(renderCountdowns, 1000);
    renderTasks();

    document.getElementById("addTaskBtn").addEventListener("click", addTask);
    document.getElementById("taskInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") addTask();
    });

    document.getElementById("taskList").addEventListener("change", (e) => {
      if (e.target.classList.contains("task-checkbox"))
        toggleTask(e.target.dataset.id);
    });
    document.getElementById("completedList").addEventListener("change", (e) => {
      if (e.target.classList.contains("task-checkbox"))
        toggleTask(e.target.dataset.id);
    });

    document.getElementById("taskList").addEventListener("dblclick", (e) => {
      const item = e.target.closest(".task-item");
      if (!item) return;
      if (
        e.target.classList.contains("task-text") ||
        e.target.closest(".task-text")
      ) {
        editTask(item.dataset.id);
      }
    });

    document.getElementById("taskList").addEventListener("click", (e) => {
      if (e.target.classList.contains("task-delete"))
        deleteTask(e.target.dataset.id);
      if (e.target.classList.contains("task-edit"))
        editTask(e.target.dataset.id);
      if (e.target.classList.contains("move-up")) moveUp(e.target.dataset.id);
      if (e.target.classList.contains("move-down"))
        moveDown(e.target.dataset.id);
    });
    document.getElementById("completedList").addEventListener("click", (e) => {
      if (e.target.classList.contains("task-delete"))
        deleteTask(e.target.dataset.id);
    });

    document
      .getElementById("categories-list")
      .addEventListener("click", (e) => {
        const pill = e.target.closest(".category-pill");
        if (!pill) return;
        if (e.target.classList.contains("cat-delete")) {
          deleteCategory(e.target.dataset.id);
          return;
        }
        state.currentCategory = pill.dataset.id;
        renderCategories();
        renderTasks();
      });

    document
      .getElementById("addCategoryBtn")
      .addEventListener("click", addCategory);

    document
      .getElementById("searchInput")
      .addEventListener("input", renderTasks);

    document
      .getElementById("themeToggle")
      .addEventListener("click", toggleTheme);

    document
      .getElementById("countdowns-list")
      .addEventListener("click", (e) => {
        const card = e.target.closest(".countdown-card");
        if (!card) return;
        if (e.target.classList.contains("cd-delete")) {
          deleteCd(e.target.dataset.id);
          return;
        }
        openCdModal(card.dataset.id);
      });

    document
      .getElementById("addCdBtn")
      .addEventListener("click", () => openCdModal(null));

    document.getElementById("bookmarks-list").addEventListener("click", (e) => {
      const icon = e.target.closest(".bookmark-icon");
      if (!icon) return;
      if (e.target.classList.contains("bm-delete")) {
        deleteBm(icon.dataset.id);
        return;
      }
      if (e.target.classList.contains("bm-edit")) {
        openBmModal(icon.dataset.id);
        return;
      }
      const bm = state.bookmarks.find((b) => b.id === icon.dataset.id);
      if (bm) window.open(bm.url, "_blank");
    });

    document
      .getElementById("addBookmarkBtn")
      .addEventListener("click", () => openBmModal(null));

    document.getElementById("bm-save-btn").addEventListener("click", saveBm);
    document
      .getElementById("bm-delete-btn")
      .addEventListener("click", () => deleteBm(_bmEditingId));
    document.getElementById("bm-url").addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveBm();
    });

    document.getElementById("cd-save-btn").addEventListener("click", saveCd);
    document
      .getElementById("cd-delete-btn")
      .addEventListener("click", () => deleteCd(_cdEditingId));
    document.getElementById("cd-title").addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveCd();
    });
    document.getElementById("cd-datetime").addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveCd();
    });

    document
      .getElementById("historyBtn")
      .addEventListener("click", openHistory);

    document
      .getElementById("completed-header")
      .addEventListener("click", toggleCompletedVisibility);

    function closeAllModals() {
      document
        .querySelectorAll(".modal")
        .forEach((m) => m.classList.add("hidden"));
    }

    document.querySelectorAll(".close-modal").forEach((btn) => {
      btn.addEventListener("click", closeAllModals);
    });
    document.querySelectorAll(".modal").forEach((m) => {
      m.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeAllModals();
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllModals();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
