document.addEventListener('DOMContentLoaded', () => {
      document.getElementById('footer-year').textContent = new Date().getFullYear();

      /* ----------------------------------------------------------------------
         1. Local Storage Keys & Date Helpers
         ---------------------------------------------------------------------- */
      const STORAGE_TASKS_KEY = 'taskflow_tasks_v1';
      const STORAGE_THEME_KEY = 'taskflow_theme';

      function getLocalDateISO(offsetDays = 0) {
        const date = new Date();
        date.setDate(date.getDate() + offsetDays);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }

      function formatDisplayDate(isoDateStr) {
        if (!isoDateStr) return 'No due date';
        const [y, m, d] = isoDateStr.split('-').map(Number);
        if (!y || !m || !d) return isoDateStr;
        const dt = new Date(y, m - 1, d);
        return dt.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        });
      }

      function isTaskOverdue(task) {
        if (task.status === 'completed' || !task.dueDate) return false;
        const todayISO = getLocalDateISO(0);
        return task.dueDate < todayISO;
      }

      /* ----------------------------------------------------------------------
         2. Initial Sample Tasks (Seeded Only on First Visit)
         ---------------------------------------------------------------------- */
      function createInitialSeedTasks() {
        const now = Date.now();
        return [
          {
            id: 'task-seed-1',
            title: 'Finalize Q4 Architecture & Sprint Deliverables',
            description: 'Review API gateway latency benchmarks, confirm milestone owners, and publish the sprint brief to the engineering channel.',
            dueDate: getLocalDateISO(-1), // Yesterday -> Demonstrates Overdue badge
            priority: 'High',
            status: 'pending',
            createdAt: now - 30000
          },
          {
            id: 'task-seed-2',
            title: 'Prepare Client Design System Handoff Deck',
            description: 'Package dark/light mode color tokens, responsive grid specs, and interactive component states.',
            dueDate: getLocalDateISO(2),
            priority: 'Medium',
            status: 'pending',
            createdAt: now - 20000
          },
          {
            id: 'task-seed-3',
            title: 'Audit Local Storage Backup & Telemetry Logs',
            description: 'Verify JSON serialization integrity and zero-error console output across mobile and desktop viewports.',
            dueDate: getLocalDateISO(0),
            priority: 'Low',
            status: 'completed',
            createdAt: now - 10000
          }
        ];
      }

      /* ----------------------------------------------------------------------
         3. Application State & Local Storage Sync
         ---------------------------------------------------------------------- */
      let tasks = [];
      let activeFilter = 'all';
      let searchQuery = '';
      let sortBy = 'due-asc';
      let editingTaskId = null;
      let pendingDeleteTaskId = null;
      let toastTimer = null;

      function loadTasksFromStorage() {
        try {
          const raw = localStorage.getItem(STORAGE_TASKS_KEY);
          if (raw === null) {
            tasks = createInitialSeedTasks();
            saveTasksToStorage();
          } else {
            const parsed = JSON.parse(raw);
            tasks = Array.isArray(parsed) ? parsed : [];
          }
        } catch (err) {
          tasks = createInitialSeedTasks();
        }
      }

      function saveTasksToStorage() {
        try {
          localStorage.setItem(STORAGE_TASKS_KEY, JSON.stringify(tasks));
        } catch (err) {
          // Ignore storage restrictions in sandboxed environments
        }
      }

      /* ----------------------------------------------------------------------
         4. DOM Element References
         ---------------------------------------------------------------------- */
      const themeToggleBtn = document.getElementById('theme-toggle-btn');
      const themeLabel = document.getElementById('theme-label');
      const clearCompletedBtn = document.getElementById('clear-completed-btn');

      // Summary Elements
      const statTotal = document.getElementById('stat-total');
      const statPending = document.getElementById('stat-pending');
      const statCompleted = document.getElementById('stat-completed');
      const statOverdue = document.getElementById('stat-overdue');
      const progressPercent = document.getElementById('progress-percent');
      const progressBar = document.getElementById('progress-bar');
      const progressFill = document.getElementById('progress-fill');

      // Form Elements
      const formPanel = document.getElementById('form-panel');
      const formHeading = document.getElementById('form-heading');
      const taskForm = document.getElementById('task-form');
      const titleInput = document.getElementById('task-title-input');
      const titleError = document.getElementById('title-error');
      const descInput = document.getElementById('task-desc-input');
      const dateInput = document.getElementById('task-date-input');
      const priorityInput = document.getElementById('task-priority-input');
      const statusInput = document.getElementById('task-status-input');
      const formSubmitLabel = document.getElementById('form-submit-label');
      const cancelEditBtn = document.getElementById('cancel-edit-btn');

      // Board Controls & List
      const searchInput = document.getElementById('search-input');
      const searchClearBtn = document.getElementById('search-clear-btn');
      const sortSelect = document.getElementById('sort-select');
      const filterPills = document.querySelectorAll('.filter-pill');
      const countAll = document.getElementById('count-all');
      const countPending = document.getElementById('count-pending');
      const countCompleted = document.getElementById('count-completed');
      const showingStatus = document.getElementById('showing-status');
      const taskListEl = document.getElementById('task-list');

      // Delete Modal & Toast
      const deleteModalBackdrop = document.getElementById('delete-modal-backdrop');
      const deleteTaskPreview = document.getElementById('delete-task-preview');
      const deleteCancelBtn = document.getElementById('delete-cancel-btn');
      const deleteConfirmBtn = document.getElementById('delete-confirm-btn');
      const toastBanner = document.getElementById('toast-banner');
      const toastMessage = document.getElementById('toast-message');

      /* ----------------------------------------------------------------------
         5. Dark / Light Theme Persistence
         ---------------------------------------------------------------------- */
      function applyTheme(theme) {
        const isDark = theme === 'dark';
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        themeLabel.textContent = isDark ? 'Light Mode' : 'Dark Mode';
        themeToggleBtn.setAttribute('aria-pressed', String(isDark));
        try {
          localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
        } catch (err) {
          // Ignore storage errors
        }
      }

      try {
        const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);
        applyTheme(savedTheme === 'light' ? 'light' : 'dark');
      } catch (err) {
        applyTheme('dark');
      }

      themeToggleBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        applyTheme(current === 'dark' ? 'light' : 'dark');
      });

      /* ----------------------------------------------------------------------
         6. Toast Confirmation Helper
         ---------------------------------------------------------------------- */
      function showToast(message) {
        toastMessage.textContent = message;
        toastBanner.classList.add('is-visible');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          toastBanner.classList.remove('is-visible');
        }, 3000);
      }

      /* ----------------------------------------------------------------------
         7. Update Summary Counts & Progress Bar
         ---------------------------------------------------------------------- */
      function updateSummaryMetrics() {
        const total = tasks.length;
        const completed = tasks.filter((t) => t.status === 'completed').length;
        const pending = total - completed;
        const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
        const pct = total === 0 ? 0 : Math.round((completed / total) * 100);

        statTotal.textContent = total;
        statPending.textContent = pending;
        statCompleted.textContent = completed;
        statOverdue.textContent = overdue;

        countAll.textContent = total;
        countPending.textContent = pending;
        countCompleted.textContent = completed;

        progressPercent.textContent = `${pct}%`;
        progressFill.style.width = `${pct}%`;
        progressBar.setAttribute('aria-valuenow', String(pct));

        clearCompletedBtn.disabled = completed === 0;
      }

      /* ----------------------------------------------------------------------
         8. Filter, Sort & Render Task Cards
         ---------------------------------------------------------------------- */
      function escapeHTML(str) {
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function getFilteredAndSortedTasks() {
        const query = searchQuery.trim().toLowerCase();
        const priorityWeight = { High: 3, Medium: 2, Low: 1 };

        const filtered = tasks.filter((task) => {
          if (activeFilter === 'pending' && task.status !== 'pending') return false;
          if (activeFilter === 'completed' && task.status !== 'completed') return false;

          if (query) {
            const inTitle = task.title.toLowerCase().includes(query);
            const inDesc = (task.description || '').toLowerCase().includes(query);
            if (!inTitle && !inDesc) return false;
          }
          return true;
        });

        return filtered.sort((a, b) => {
          if (sortBy === 'due-asc') {
            if (!a.dueDate && !b.dueDate) return b.createdAt - a.createdAt;
            if (!a.dueDate) return 1;
            if (!b.dueDate) return -1;
            return a.dueDate.localeCompare(b.dueDate);
          }
          if (sortBy === 'due-desc') {
            if (!a.dueDate && !b.dueDate) return b.createdAt - a.createdAt;
            if (!a.dueDate) return 1;
            if (!b.dueDate) return -1;
            return b.dueDate.localeCompare(a.dueDate);
          }
          if (sortBy === 'priority-desc') {
            return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
          }
          if (sortBy === 'priority-asc') {
            return (priorityWeight[a.priority] || 0) - (priorityWeight[b.priority] || 0);
          }
          return b.createdAt - a.createdAt;
        });
      }

      function renderTasks() {
        updateSummaryMetrics();
        const visibleTasks = getFilteredAndSortedTasks();

        showingStatus.textContent = `Showing ${visibleTasks.length} of ${tasks.length} task${tasks.length === 1 ? '' : 's'}`;

        if (visibleTasks.length === 0) {
          const isEmptyWorkspace = tasks.length === 0;
          taskListEl.innerHTML = `
            <div class="empty-state">
              <div class="empty-icon" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="9 11 12 14 22 4"></polyline>
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                </svg>
              </div>
              <h3 class="empty-title">${isEmptyWorkspace ? 'No tasks in your workspace yet' : 'No matching tasks found'}</h3>
              <p class="empty-desc">
                ${
                  isEmptyWorkspace
                    ? 'Use the Create New Task panel to add your first task with a priority level and due date.'
                    : 'Try clearing your search query or switching between All, Pending, and Completed filters.'
                }
              </p>
            </div>
          `;
          return;
        }

        taskListEl.innerHTML = visibleTasks
          .map((task) => {
            const isCompleted = task.status === 'completed';
            const overdue = isTaskOverdue(task);
            const isEditing = task.id === editingTaskId;
            const priorityClass = `priority-${task.priority.toLowerCase()}`;
            const badgePriorityClass = `badge-priority-${task.priority.toLowerCase()}`;

            return `
              <article
                class="task-card ${priorityClass} ${isCompleted ? 'is-completed' : ''} ${overdue ? 'is-overdue' : ''} ${isEditing ? 'is-being-edited' : ''}"
                data-task-id="${task.id}"
              >
                <button
                  type="button"
                  class="complete-toggle-btn"
                  data-action="toggle"
                  data-id="${task.id}"
                  aria-label="${isCompleted ? 'Mark task as pending' : 'Mark task as completed'}"
                  aria-pressed="${isCompleted}"
                  title="${isCompleted ? 'Mark as Pending' : 'Mark as Completed'}"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </button>

                <div class="task-body">
                  <div class="task-title-row">
                    <h3 class="task-title">${escapeHTML(task.title)}</h3>
                  </div>

                  ${
                    task.description
                      ? `<p class="task-desc">${escapeHTML(task.description)}</p>`
                      : ''
                  }

                  <div class="task-badges">
                    <span class="badge ${badgePriorityClass}">${task.priority} Priority</span>
                    <span class="badge ${isCompleted ? 'badge-status-completed' : 'badge-status-pending'}">
                      ${isCompleted ? 'Completed' : 'Pending'}
                    </span>
                    <span class="badge badge-date">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="16" y1="2" x2="16" y2="6"></line>
                        <line x1="8" y1="2" x2="8" y2="6"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                      </svg>
                      ${formatDisplayDate(task.dueDate)}
                    </span>
                    ${overdue ? `<span class="badge badge-overdue">Overdue</span>` : ''}
                  </div>
                </div>

                <div class="task-actions">
                  <button
                    type="button"
                    class="icon-action-btn is-edit"
                    data-action="edit"
                    data-id="${task.id}"
                    aria-label="Edit ${escapeHTML(task.title)}"
                    title="Edit task"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                    </svg>
                  </button>

                  <button
                    type="button"
                    class="icon-action-btn is-delete"
                    data-action="delete"
                    data-id="${task.id}"
                    aria-label="Delete ${escapeHTML(task.title)}"
                    title="Delete task"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                  </button>
                </div>
              </article>
            `;
          })
          .join('');
      }

      /* ----------------------------------------------------------------------
         9. Form Submission (Create & Update Modes) & Validation
         ---------------------------------------------------------------------- */
      function resetFormToCreateMode() {
        editingTaskId = null;
        formPanel.classList.remove('is-editing');
        formHeading.textContent = 'Create New Task';
        formSubmitLabel.textContent = 'Save Task';
        taskForm.reset();
        dateInput.value = getLocalDateISO(1);
        priorityInput.value = 'Medium';
        statusInput.value = 'pending';
        titleInput.classList.remove('has-error');
        titleError.classList.remove('is-visible');
      }

      function enterEditMode(taskId) {
        const target = tasks.find((t) => t.id === taskId);
        if (!target) return;

        editingTaskId = target.id;
        formPanel.classList.add('is-editing');
        formHeading.textContent = 'Edit Task';
        formSubmitLabel.textContent = 'Update Task';

        titleInput.value = target.title;
        descInput.value = target.description || '';
        dateInput.value = target.dueDate || '';
        priorityInput.value = target.priority || 'Medium';
        statusInput.value = target.status || 'pending';

        titleInput.classList.remove('has-error');
        titleError.classList.remove('is-visible');

        renderTasks();
        formPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        titleInput.focus();
      }

      titleInput.addEventListener('input', () => {
        if (titleInput.value.trim().length > 0) {
          titleInput.classList.remove('has-error');
          titleError.classList.remove('is-visible');
        }
      });

      taskForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const trimmedTitle = titleInput.value.trim();

        // Prevent empty task titles
        if (!trimmedTitle) {
          titleInput.classList.add('has-error');
          titleError.classList.add('is-visible');
          titleInput.focus();
          return;
        }

        const taskPayload = {
          title: trimmedTitle,
          description: descInput.value.trim(),
          dueDate: dateInput.value,
          priority: priorityInput.value,
          status: statusInput.value
        };

        if (editingTaskId) {
          tasks = tasks.map((t) =>
            t.id === editingTaskId ? { ...t, ...taskPayload } : t
          );
          saveTasksToStorage();
          resetFormToCreateMode();
          renderTasks();
          showToast('Task updated successfully!');
        } else {
          const newTask = {
            id: `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            ...taskPayload,
            createdAt: Date.now()
          };
          tasks.unshift(newTask);
          saveTasksToStorage();
          resetFormToCreateMode();
          renderTasks();
          showToast(
            newTask.status === 'completed'
              ? 'Task added and marked as Completed!'
              : 'New task saved to workspace!'
          );
        }
      });

      cancelEditBtn.addEventListener('click', () => {
        resetFormToCreateMode();
        renderTasks();
      });

      /* ----------------------------------------------------------------------
         10. Task Card Actions (Toggle Complete, Edit, Delete Confirmation)
         ---------------------------------------------------------------------- */
      function toggleTaskStatus(taskId) {
        let becameCompleted = false;
        tasks = tasks.map((t) => {
          if (t.id !== taskId) return t;
          const nextStatus = t.status === 'completed' ? 'pending' : 'completed';
          if (nextStatus === 'completed') becameCompleted = true;
          return { ...t, status: nextStatus };
        });

        saveTasksToStorage();
        renderTasks();

        if (becameCompleted) {
          showToast('Task marked as Completed!');
        }
      }

      function openDeleteModal(taskId) {
        const target = tasks.find((t) => t.id === taskId);
        if (!target) return;

        pendingDeleteTaskId = taskId;
        deleteTaskPreview.textContent = target.title;
        deleteModalBackdrop.hidden = false;
        void deleteModalBackdrop.offsetWidth;
        deleteModalBackdrop.classList.add('is-open');
        deleteConfirmBtn.focus();
      }

      function closeDeleteModal() {
        pendingDeleteTaskId = null;
        deleteModalBackdrop.classList.remove('is-open');
        setTimeout(() => {
          deleteModalBackdrop.hidden = true;
        }, 220);
      }

      deleteConfirmBtn.addEventListener('click', () => {
        if (!pendingDeleteTaskId) return;
        const deletedId = pendingDeleteTaskId;

        tasks = tasks.filter((t) => t.id !== deletedId);
        if (editingTaskId === deletedId) {
          resetFormToCreateMode();
        }

        saveTasksToStorage();
        closeDeleteModal();
        renderTasks();
        showToast('Task permanently deleted.');
      });

      deleteCancelBtn.addEventListener('click', closeDeleteModal);
      deleteModalBackdrop.addEventListener('click', (e) => {
        if (e.target === deleteModalBackdrop) {
          closeDeleteModal();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !deleteModalBackdrop.hidden) {
          closeDeleteModal();
        }
      });

      // Delegate Task Card Button Clicks
      taskListEl.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-action]');
        if (!actionBtn) return;

        const { action, id } = actionBtn.dataset;
        if (action === 'toggle') {
          toggleTaskStatus(id);
        } else if (action === 'edit') {
          enterEditMode(id);
        } else if (action === 'delete') {
          openDeleteModal(id);
        }
      });

      // Clear Completed Tasks
      clearCompletedBtn.addEventListener('click', () => {
        const completedCount = tasks.filter((t) => t.status === 'completed').length;
        if (completedCount === 0) return;

        if (editingTaskId) {
          const editedTask = tasks.find((t) => t.id === editingTaskId);
          if (editedTask && editedTask.status === 'completed') {
            resetFormToCreateMode();
          }
        }

        tasks = tasks.filter((t) => t.status !== 'completed');
        saveTasksToStorage();
        renderTasks();
        showToast(`Cleared ${completedCount} completed task${completedCount === 1 ? '' : 's'}.`);
      });

      /* ----------------------------------------------------------------------
         11. Search, Status Filters & Sorting Event Listeners
         ---------------------------------------------------------------------- */
      searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value;
        searchClearBtn.classList.toggle('is-visible', searchQuery.length > 0);
        renderTasks();
      });

      searchClearBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        searchClearBtn.classList.remove('is-visible');
        renderTasks();
        searchInput.focus();
      });

      filterPills.forEach((pill) => {
        pill.addEventListener('click', () => {
          const selected = pill.dataset.filter;
          if (selected === activeFilter) return;

          activeFilter = selected;
          filterPills.forEach((p) => {
            const match = p.dataset.filter === activeFilter;
            p.classList.toggle('is-active', match);
            p.setAttribute('aria-pressed', String(match));
          });

          renderTasks();
        });
      });

      sortSelect.addEventListener('change', () => {
        sortBy = sortSelect.value;
        renderTasks();
      });

      /* ----------------------------------------------------------------------
         12. Initialize Workspace
         ---------------------------------------------------------------------- */
      loadTasksFromStorage();
      dateInput.value = getLocalDateISO(1);
      renderTasks();
    });