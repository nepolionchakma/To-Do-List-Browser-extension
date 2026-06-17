(() => {
  const STORAGE_KEY = 'todo_data';
  const BG_KEY = 'todo_bg';

  const state = {
    categories: [],
    tasks: [],
    history: [],
    currentCategory: null,
    theme: 'light',
    countdown: null,
    _bgIdx: 0,
    _ready: false
  };

  function storageGet(keys) {
    return new Promise(resolve => {
      try { chrome.storage.local.get(keys, resolve); }
      catch (e) { resolve({}); }
    });
  }

  function storageSet(data) {
    return new Promise(resolve => {
      try { chrome.storage.local.set(data, resolve); }
      catch (e) { resolve(); }
    });
  }

  async function loadState() {
    try {
      const saved = await storageGet(STORAGE_KEY);
      if (saved && saved[STORAGE_KEY]) {
        Object.assign(state, saved[STORAGE_KEY]);
      }
    } catch (e) { console.error('Load error:', e); }
    if (!state.categories.length) {
      state.categories.push({ id: 'default', name: 'General' });
      state.currentCategory = 'default';
    }
    if (state.countdown && typeof state.countdown.target === 'string') {
      state.countdown.target = new Date(state.countdown.target).getTime();
    }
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
          countdown: state.countdown
        }
      });
    } catch (e) { console.error('Save error:', e); }
  }

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function formatAMPM(d) {
    let h = d.getHours();
    const m = d.getMinutes();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  function formatDateNumeric(d) {
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
  }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    const timeStr = formatAMPM(d);
    const dateStr = formatDateNumeric(d);
    if (d.toDateString() === now.toDateString()) return `${timeStr}`;
    const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${timeStr}`;
    return `${dateStr} ${timeStr}`;
  }

  function formatDateFull() {
    const d = new Date();
    const opts = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
    return d.toLocaleDateString('en-US', opts);
  }

  function formatTimeFull() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const ampm = d.getHours() >= 12 ? 'PM' : 'AM';
    let h = d.getHours() % 12 || 12;
    return `${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
  }

  function getFilteredTasks() {
    let tasks = state.tasks.filter(t => !t.completed);
    const catId = state.currentCategory;
    if (catId) tasks = tasks.filter(t => t.categoryId === catId);
    const q = document.getElementById('searchInput').value.toLowerCase().trim();
    if (q) tasks = tasks.filter(t => t.title.toLowerCase().includes(q));
    return tasks;
  }

  function getCompletedTasks() {
    let tasks = state.tasks.filter(t => t.completed);
    const catId = state.currentCategory;
    if (catId) tasks = tasks.filter(t => t.categoryId === catId);
    const q = document.getElementById('searchInput').value.toLowerCase().trim();
    if (q) tasks = tasks.filter(t => t.title.toLowerCase().includes(q));
    return tasks;
  }

  function renderDateTime() {
    document.getElementById('date-display').textContent = formatDateFull();
    document.getElementById('time-display').textContent = formatTimeFull();
  }

  function renderCategories() {
    const container = document.getElementById('categories-list');
    container.innerHTML = state.categories.map(c => `
      <div class="category-pill ${state.currentCategory === c.id ? 'active' : ''}" data-id="${c.id}">
        <span class="cat-name">${esc(c.name)}</span>
        ${c.id !== 'default' ? `<button class="cat-delete" data-id="${c.id}">&times;</button>` : ''}
      </div>
    `).join('');
  }

  function renderTasks() {
    const tasks = getFilteredTasks();
    const container = document.getElementById('taskList');
    const empty = document.getElementById('emptyState');

    if (!tasks.length) {
      container.innerHTML = '';
      empty.style.display = 'block';
    } else {
      empty.style.display = 'none';
      container.innerHTML = tasks.map((t, i) => `
        <li class="task-item" data-id="${t.id}">
          <input type="checkbox" class="task-checkbox" data-id="${t.id}" />
          <span class="task-text">${esc(t.title)}</span>
          <span class="task-time">${formatTime(t.createdAt)}</span>
          <div class="task-arrows">
            <button class="move-up" data-id="${t.id}" ${i === 0 ? 'disabled' : ''}>&#9650;</button>
            <button class="move-down" data-id="${t.id}" ${i === tasks.length - 1 ? 'disabled' : ''}>&#9660;</button>
          </div>
          <button class="task-delete" data-id="${t.id}">&times;</button>
        </li>
      `).join('');
    }

    renderCompleted();
  }

  function renderCompleted() {
    const tasks = getCompletedTasks();
    const container = document.getElementById('completedList');
    const count = document.getElementById('completed-count');
    count.textContent = tasks.length;

    if (!tasks.length) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = tasks.map(t => `
      <li class="task-item completed" data-id="${t.id}">
        <input type="checkbox" class="task-checkbox" data-id="${t.id}" checked />
        <span class="task-text">${esc(t.title)}</span>
        <span class="task-time">${formatTime(t.createdAt)}</span>
        <button class="task-delete" data-id="${t.id}">&times;</button>
      </li>
    `).join('');
  }

  function computeCountdown() {
    if (!state.countdown || state.countdown.target == null) return null;
    const diff = state.countdown.target - Date.now();
    if (diff <= 0) return { expired: true };
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return { days, hours, minutes, seconds, expired: false };
  }

  function renderCountdown() {
    const area = document.getElementById('countdown-area');
    const cd = computeCountdown();
    if (!state.countdown || state.countdown.target == null) {
      area.innerHTML = `<button class="countdown-pill empty" id="openCdBtn">+ Countdown</button>`;
      return;
    }
    if (!cd || cd.expired) {
      area.innerHTML = `<button class="countdown-pill" id="openCdBtn" style="background:var(--danger)">${esc(state.countdown.title || 'Countdown')} — Expired</button>`;
      return;
    }
    const parts = [];
    if (cd.days > 0) parts.push(`${cd.days}d`);
    parts.push(`${cd.hours}h ${cd.minutes}m ${cd.seconds}s`);
    const label = state.countdown.title ? `${esc(state.countdown.title)} — ` : '';
    area.innerHTML = `<button class="countdown-pill" id="openCdBtn">${label}<span class="cd-value">${parts.join(' ')}</span></button>`;
  }

  function tsToLocalStr(ts) {
    if (ts == null) return '';
    const d = new Date(ts);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function openCountdownModal() {
    document.getElementById('cd-title').value = state.countdown?.title || '';
    document.getElementById('cd-datetime').value = tsToLocalStr(state.countdown?.target);
    document.getElementById('cd-remove-btn').style.display = state.countdown?.target ? 'block' : 'none';
    document.querySelector('#countdown-modal .modal-header h2').textContent = state.countdown?.target ? 'Edit Countdown' : 'New Countdown';
    document.getElementById('countdown-modal').classList.remove('hidden');
  }

  function saveCountdown() {
    const title = document.getElementById('cd-title').value.trim();
    const raw = document.getElementById('cd-datetime').value;
    if (!raw) return;
    state.countdown = {
      title,
      target: new Date(raw).getTime()
    };
    saveState();
    document.getElementById('countdown-modal').classList.add('hidden');
    renderCountdown();
  }

  function removeCountdown() {
    state.countdown = null;
    saveState();
    document.getElementById('countdown-modal').classList.add('hidden');
    renderCountdown();
  }

  function esc(str) {
    if (!str) return '';
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  function addTask() {
    const input = document.getElementById('taskInput');
    const title = input.value.trim();
    if (!title) return;

    const catId = state.currentCategory || 'default';

    state.tasks.push({
      id: generateId(),
      title,
      categoryId: catId,
      completed: false,
      createdAt: new Date().toISOString()
    });

    input.value = '';
    saveState();
    renderTasks();
    input.focus();
  }

  function editTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    const newTitle = prompt('Edit task:', task.title);
    if (newTitle && newTitle.trim()) {
      task.title = newTitle.trim();
      saveState();
      renderTasks();
    }
  }

  function toggleTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    task.completed = !task.completed;

    if (task.completed) {
      state.history.push({
        id: generateId(),
        title: task.title,
        completedAt: new Date().toISOString()
      });
    }

    saveState();
    renderTasks();
  }

  function deleteTask(id) {
    state.tasks = state.tasks.filter(t => t.id !== id);
    saveState();
    renderTasks();
  }

  function moveUp(id) {
    const tasks = getFilteredTasks();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx <= 0) return;
    const realIdx = state.tasks.findIndex(t => t.id === id);
    const swapIdx = state.tasks.findIndex(t => t.id === tasks[idx - 1].id);
    [state.tasks[realIdx], state.tasks[swapIdx]] = [state.tasks[swapIdx], state.tasks[realIdx]];
    saveState();
    renderTasks();
  }

  function moveDown(id) {
    const tasks = getFilteredTasks();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1 || idx >= tasks.length - 1) return;
    const realIdx = state.tasks.findIndex(t => t.id === id);
    const swapIdx = state.tasks.findIndex(t => t.id === tasks[idx + 1].id);
    [state.tasks[realIdx], state.tasks[swapIdx]] = [state.tasks[swapIdx], state.tasks[realIdx]];
    saveState();
    renderTasks();
  }

  function addCategory() {
    const name = prompt('Category name:');
    if (!name || !name.trim()) return;
    const id = generateId();
    state.categories.push({ id, name: name.trim() });
    state.currentCategory = id;
    saveState();
    renderCategories();
    renderTasks();
  }

  function deleteCategory(id) {
    if (id === 'default') return;
    if (!confirm(`Delete category and its tasks?`)) return;
    state.tasks = state.tasks.filter(t => t.categoryId !== id);
    state.categories = state.categories.filter(c => c.id !== id);
    if (state.currentCategory === id) state.currentCategory = 'default';
    saveState();
    renderCategories();
    renderTasks();
  }

  function toggleTheme() {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    saveState();
  }

  async function setRandomBackground() {
    try {
      const saved = await storageGet(BG_KEY);
      if (saved && saved[BG_KEY] !== undefined) state._bgIdx = saved[BG_KEY];
    } catch(e) {}
    const idx = state._bgIdx || 0;
    const url = `https://picsum.photos/1920/1080?random=${idx}`;
    document.getElementById('app').style.backgroundImage = `url(${url})`;
    state._bgIdx = (idx + 1) % 200;
    try { await storageSet({ [BG_KEY]: state._bgIdx }); } catch(e) {}
  }

  function openHistory() {
    const container = document.getElementById('historyList');
    const empty = document.getElementById('emptyHistory');
    if (!state.history.length) {
      container.innerHTML = '';
      empty.style.display = 'block';
    } else {
      empty.style.display = 'none';
      container.innerHTML = state.history.slice().reverse().map(h => `
        <li>
          <span>${esc(h.title)}</span>
          <span class="h-date">${formatTime(h.completedAt)}</span>
        </li>
      `).join('');
    }
    document.getElementById('history-modal').classList.remove('hidden');
  }

  function toggleCompletedVisibility() {
    const list = document.getElementById('completedList');
    const btn = document.getElementById('toggleCompletedBtn');
    list.classList.toggle('hidden');
    btn.classList.toggle('collapsed');
  }

  async function init() {
    await loadState();

    document.documentElement.setAttribute('data-theme', state.theme);

    await setRandomBackground();

    renderDateTime();
    setInterval(renderDateTime, 1000);

    renderCategories();
    renderCountdown();
    setInterval(renderCountdown, 1000);
    renderTasks();

    document.getElementById('addTaskBtn').addEventListener('click', addTask);
    document.getElementById('taskInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') addTask();
    });

    document.getElementById('taskList').addEventListener('change', e => {
      if (e.target.classList.contains('task-checkbox')) toggleTask(e.target.dataset.id);
    });
    document.getElementById('completedList').addEventListener('change', e => {
      if (e.target.classList.contains('task-checkbox')) toggleTask(e.target.dataset.id);
    });

    document.getElementById('taskList').addEventListener('dblclick', e => {
      const item = e.target.closest('.task-item');
      if (!item) return;
      if (e.target.classList.contains('task-text') || e.target.closest('.task-text')) {
        editTask(item.dataset.id);
      }
    });

    document.getElementById('taskList').addEventListener('click', e => {
      if (e.target.classList.contains('task-delete')) deleteTask(e.target.dataset.id);
      if (e.target.classList.contains('move-up')) moveUp(e.target.dataset.id);
      if (e.target.classList.contains('move-down')) moveDown(e.target.dataset.id);
    });
    document.getElementById('completedList').addEventListener('click', e => {
      if (e.target.classList.contains('task-delete')) deleteTask(e.target.dataset.id);
    });

    document.getElementById('categories-list').addEventListener('click', e => {
      const pill = e.target.closest('.category-pill');
      if (!pill) return;
      if (e.target.classList.contains('cat-delete')) {
        deleteCategory(e.target.dataset.id);
        return;
      }
      state.currentCategory = pill.dataset.id;
      renderCategories();
      renderTasks();
    });

    document.getElementById('addCategoryBtn').addEventListener('click', addCategory);

    document.getElementById('searchInput').addEventListener('input', renderTasks);

    document.getElementById('themeToggle').addEventListener('click', toggleTheme);

    document.getElementById('countdown-area').addEventListener('click', e => {
      if (e.target.closest('#openCdBtn')) openCountdownModal();
    });

    document.getElementById('cd-save-btn').addEventListener('click', saveCountdown);
    document.getElementById('cd-remove-btn').addEventListener('click', removeCountdown);
    document.getElementById('cd-title').addEventListener('keydown', e => {
      if (e.key === 'Enter') saveCountdown();
    });
    document.getElementById('cd-datetime').addEventListener('keydown', e => {
      if (e.key === 'Enter') saveCountdown();
    });

    document.getElementById('historyBtn').addEventListener('click', openHistory);

    document.getElementById('completed-header').addEventListener('click', toggleCompletedVisibility);

    function closeAllModals() {
      document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
    }

    document.querySelectorAll('.close-modal').forEach(btn => {
      btn.addEventListener('click', closeAllModals);
    });
    document.querySelectorAll('.modal').forEach(m => {
      m.addEventListener('click', e => {
        if (e.target === e.currentTarget) closeAllModals();
      });
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeAllModals();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
