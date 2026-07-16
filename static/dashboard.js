// Antigravity Task Dashboard Controller

// DOM elements
const badgeAll = document.getElementById('badgeAll');
const badgeToday = document.getElementById('badgeToday');
const badgeUpcoming = document.getElementById('badgeUpcoming');
const badgeOverdue = document.getElementById('badgeOverdue');
const badgeCompleted = document.getElementById('badgeCompleted');

const statTotal = document.getElementById('statTotal');
const statPending = document.getElementById('statPending');
const statOverdue = document.getElementById('statOverdue');

const progressCircle = document.getElementById('progressCircle');
const progressText = document.getElementById('progressText');

const tasksList = document.getElementById('tasksList');
const searchInput = document.getElementById('searchInput');
const btnAddTask = document.getElementById('btnAddTask');

// Modal Elements
const taskModal = document.getElementById('taskModal');
const btnCloseModal = document.getElementById('btnCloseModal');
const btnCancelTask = document.getElementById('btnCancelTask');
const taskForm = document.getElementById('taskForm');
const modalTitle = document.getElementById('modalTitle');
const taskTitle = document.getElementById('taskTitle');
const taskDesc = document.getElementById('taskDesc');
const taskCategory = document.getElementById('taskCategory');
const taskDueDate = document.getElementById('taskDueDate');
const taskTags = document.getElementById('taskTags');
const priorityOptions = document.querySelectorAll('.priority-option');

// Filters & Categories
const filterLinks = document.querySelectorAll('.sidebar-nav .nav-link');
const categoryItems = document.querySelectorAll('.categories-list .category-item');

// State variables
let currentFilter = 'all'; // all, today, upcoming, overdue, completed
let currentCategory = 'all'; // all, Work, Personal, Shopping, Fitness, Finance
let searchQuery = '';
let editingTaskId = null; // null for add mode, taskId string for edit mode
let selectedPriority = 'medium'; // default for new task

// Get local date string in YYYY-MM-DD format
function getLocalDateString() {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// XSS Prevention Utility
function escapeHTML(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

// Fetch stats and update UI widgets
async function fetchStats() {
    try {
        const res = await fetch('/api/stats');
        if (!res.ok) throw new Error('Failed to fetch stats');
        const stats = await res.json();

        // Update stats cards
        if (statTotal) statTotal.textContent = stats.total || 0;
        if (statPending) statPending.textContent = stats.pending || 0;
        if (statOverdue) statOverdue.textContent = stats.overdue || 0;

        // Update sidebar badges
        if (badgeAll) badgeAll.textContent = stats.total || 0;
        if (badgeToday) badgeToday.textContent = stats.due_today || 0;
        if (badgeUpcoming) badgeUpcoming.textContent = stats.upcoming || 0;
        if (badgeOverdue) badgeOverdue.textContent = stats.overdue || 0;
        if (badgeCompleted) badgeCompleted.textContent = stats.completed || 0;

        // Update categories counts in sidebar
        categoryItems.forEach(item => {
            const catName = item.dataset.category;
            const badge = item.querySelector('.badge');
            if (badge) {
                if (catName === 'all') {
                    badge.textContent = stats.total || 0;
                } else {
                    badge.textContent = stats.categories[catName] || 0;
                }
            }
        });

        // Compute and update success rate circular progress
        const total = stats.total || 0;
        const completed = stats.completed || 0;
        const rate = total > 0 ? Math.round((completed / total) * 100) : 0;

        if (progressText) progressText.textContent = `${rate}%`;
        if (progressCircle) {
            // stroke-dasharray is 100, stroke-dashoffset is 100 originally in CSS
            // percentage rate maps directly to dashoffset (100 - rate)
            progressCircle.style.strokeDashoffset = 100 - rate;
        }
    } catch (err) {
        console.error('Error fetching stats:', err);
    }
}

// Fetch tasks and render in the UI
async function fetchTasks() {
    try {
        let status = 'all';
        let timeFilter = 'all';

        if (currentFilter === 'completed') {
            status = 'completed';
        } else if (currentFilter !== 'all') {
            status = 'pending';
            timeFilter = currentFilter;
        }

        const params = new URLSearchParams();
        if (status !== 'all') params.append('status', status);
        if (timeFilter !== 'all') params.append('time_filter', timeFilter);
        if (currentCategory !== 'all') params.append('category', currentCategory);
        if (searchQuery) params.append('q', searchQuery);

        const res = await fetch(`/api/tasks?${params.toString()}`);
        if (!res.ok) throw new Error('Failed to fetch tasks');
        const tasks = await res.json();

        renderTasks(tasks);
    } catch (err) {
        console.error('Error fetching tasks:', err);
        if (tasksList) {
            tasksList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">❌</div>
                    <h3>Error loading tasks</h3>
                    <p>Could not retrieve tasks. Please try again later.</p>
                </div>
            `;
        }
    }
}

// Render task items list
function renderTasks(tasks) {
    if (!tasksList) return;
    tasksList.innerHTML = '';

    if (tasks.length === 0) {
        tasksList.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">📁</div>
                <h3>No tasks found</h3>
                <p>Try adjustments to your filters, or create a new task!</p>
            </div>
        `;
        return;
    }

    const todayStr = getLocalDateString();

    tasks.forEach(task => {
        const isCompleted = task.status === 'completed';
        const priorityClass = `priority-${task.priority}`; // priority-high, priority-medium, priority-low
        const checkedAttr = isCompleted ? 'checked' : '';
        const completedClass = isCompleted ? 'completed' : '';

        // Format due date pill
        let dueDateHTML = '';
        if (task.due_date) {
            let pillClass = 'due-date';
            let pillText = `📅 ${task.due_date}`;

            if (!isCompleted) {
                if (task.due_date === todayStr) {
                    pillClass = 'due-date today';
                    pillText = '📅 Today';
                } else if (task.due_date < todayStr) {
                    pillClass = 'due-date overdue';
                    pillText = `⚠️ Overdue (${task.due_date})`;
                }
            }
            dueDateHTML = `<span class="meta-pill ${pillClass}">${pillText}</span>`;
        }

        // Category pill formatting
        const categoryLower = task.category ? task.category.toLowerCase() : 'general';
        const categoryHTML = `
            <span class="meta-pill category-tag">
                <span class="dot ${categoryLower}"></span>
                ${task.category || 'General'}
            </span>
        `;

        // Priority pill formatting
        const priorityHTML = `
            <span class="meta-pill priority-tag ${task.priority}">
                ${task.priority}
            </span>
        `;

        // Tags formatting
        let tagsHTML = '';
        if (task.tags && task.tags.length > 0) {
            tagsHTML = `
                <div class="task-tags">
                    ${task.tags.map(tag => `<span class="tag-label">#${escapeHTML(tag)}</span>`).join('')}
                </div>
            `;
        }

        // Build element
        const taskEl = document.createElement('div');
        taskEl.className = `task-item ${priorityClass} ${completedClass}`;
        taskEl.dataset.id = task._id;

        taskEl.innerHTML = `
            <div class="task-left">
                <label class="checkbox-container">
                    <input type="checkbox" class="task-checkbox" ${checkedAttr}>
                    <span class="checkmark"></span>
                </label>
                <div class="task-details">
                    <h4 class="task-title">${escapeHTML(task.title)}</h4>
                    ${task.description ? `<p class="task-desc">${escapeHTML(task.description)}</p>` : ''}
                    <div class="task-meta">
                        ${dueDateHTML}
                        ${categoryHTML}
                        ${priorityHTML}
                        ${tagsHTML}
                    </div>
                </div>
            </div>
            <div class="task-actions">
                <button class="btn-action edit-task" title="Edit Task">✏️</button>
                <button class="btn-action delete-task" title="Delete Task">🗑️</button>
            </div>
        `;

        // Checkbox status toggle
        const checkbox = taskEl.querySelector('.task-checkbox');
        checkbox.addEventListener('change', async (e) => {
            const newStatus = e.target.checked ? 'completed' : 'pending';
            await toggleTaskStatus(task._id, newStatus);
        });

        // Edit button action
        const editBtn = taskEl.querySelector('.edit-task');
        editBtn.addEventListener('click', () => {
            openEditModal(task);
        });

        // Delete button action
        const deleteBtn = taskEl.querySelector('.delete-task');
        deleteBtn.addEventListener('click', () => {
            deleteTaskItem(task._id);
        });

        tasksList.appendChild(taskEl);
    });
}

// Update task completion status
async function toggleTaskStatus(taskId, newStatus) {
    try {
        const res = await fetch(`/api/tasks/${taskId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        if (!res.ok) throw new Error('Failed to update status');

        await fetchStats();
        await fetchTasks();
    } catch (err) {
        console.error('Error toggling task status:', err);
        alert('Failed to update task status. Please refresh and try again.');
        await fetchTasks();
    }
}

// Delete task item
async function deleteTaskItem(taskId) {
    if (!confirm('Are you sure you want to delete this task?')) return;
    try {
        const res = await fetch(`/api/tasks/${taskId}`, {
            method: 'DELETE'
        });
        if (!res.ok) throw new Error('Failed to delete task');

        await fetchStats();
        await fetchTasks();
    } catch (err) {
        console.error('Error deleting task:', err);
        alert('Failed to delete task. Please try again.');
    }
}

// Open modal in Create mode
function openAddModal() {
    editingTaskId = null;
    modalTitle.textContent = 'Add New Task';
    taskForm.reset();

    // Default priority level 'medium'
    selectedPriority = 'medium';
    priorityOptions.forEach(opt => {
        opt.classList.remove('selected');
        if (opt.dataset.priority === 'medium') {
            opt.classList.add('selected');
        }
    });

    // Default category based on current selected category filter (if valid)
    const validCategories = ['General', 'Work', 'Personal', 'Shopping', 'Fitness', 'Finance'];
    if (currentCategory && currentCategory !== 'all' && validCategories.includes(currentCategory)) {
        taskCategory.value = currentCategory;
    } else {
        taskCategory.value = 'General';
    }

    if (taskModal) taskModal.classList.add('active');
}

// Open modal in Edit mode
function openEditModal(task) {
    editingTaskId = task._id;
    modalTitle.textContent = 'Edit Task';

    taskTitle.value = task.title || '';
    taskDesc.value = task.description || '';
    taskCategory.value = task.category || 'General';
    taskDueDate.value = task.due_date || '';
    taskTags.value = task.tags ? task.tags.join(', ') : '';

    // Set priority option active state
    selectedPriority = task.priority || 'medium';
    priorityOptions.forEach(opt => {
        opt.classList.remove('selected');
        if (opt.dataset.priority === selectedPriority) {
            opt.classList.add('selected');
        }
    });

    if (taskModal) taskModal.classList.add('active');
}

// Close the modal and reset state
function closeModal() {
    if (taskModal) taskModal.classList.remove('active');
    editingTaskId = null;
    taskForm.reset();
}

// Handle Add/Edit Form submission
async function handleFormSubmit(e) {
    e.preventDefault();

    const title = taskTitle.value.trim();
    if (!title) {
        alert('Task title is required.');
        return;
    }

    const description = taskDesc.value.trim();
    const category = taskCategory.value;
    const due_date = taskDueDate.value;
    const tags = taskTags.value.split(',')
        .map(t => t.trim())
        .filter(t => t.length > 0);

    const payload = {
        title,
        description,
        category,
        due_date,
        priority: selectedPriority,
        tags
    };

    try {
        let url = '/api/tasks';
        let method = 'POST';

        if (editingTaskId) {
            url = `/api/tasks/${editingTaskId}`;
            method = 'PUT';
        }

        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Failed to save task');

        closeModal();
        await fetchStats();
        await fetchTasks();
    } catch (err) {
        console.error('Error saving task:', err);
        alert('Failed to save task. Please check details and try again.');
    }
}

// Set up UI interactions
function initEventListeners() {
    // Priority options selection toggle
    priorityOptions.forEach(opt => {
        opt.addEventListener('click', () => {
            priorityOptions.forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
            selectedPriority = opt.dataset.priority;
        });
    });

    // Sidebar navigation filters click
    filterLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            filterLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');

            currentFilter = link.dataset.filter;
            fetchTasks();
        });
    });

    // Sidebar category list click
    categoryItems.forEach(item => {
        item.addEventListener('click', () => {
            categoryItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            currentCategory = item.dataset.category;
            fetchTasks();
        });
    });

    // Search bar filtering with slight debounce
    let searchTimeout = null;
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                searchQuery = e.target.value.trim();
                fetchTasks();
            }, 250);
        });
    }

    // Modal control events
    if (btnAddTask) btnAddTask.addEventListener('click', openAddModal);
    if (btnCloseModal) btnCloseModal.addEventListener('click', closeModal);
    if (btnCancelTask) btnCancelTask.addEventListener('click', closeModal);

    if (taskModal) {
        taskModal.addEventListener('click', (e) => {
            if (e.target === taskModal) {
                closeModal();
            }
        });
    }

    if (taskForm) taskForm.addEventListener('submit', handleFormSubmit);
}

// Run setup on load
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    fetchStats();
    fetchTasks();
});
