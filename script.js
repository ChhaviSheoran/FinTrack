document.addEventListener('DOMContentLoaded', () => {

    let userProfile = JSON.parse(localStorage.getItem('user')) || { username: 'Guest', currency: '$' };
    let storageKey = `transactions_${userProfile.username}`;
    let trashKey = `trash_${userProfile.username}`;
    let transactions = JSON.parse(localStorage.getItem(storageKey)) || [];
    let trash = JSON.parse(localStorage.getItem(trashKey)) || [];
    let myChart = null;
    // Display-only secondary currency (does not mutate stored amounts). null when off.
    let displayCurrency = localStorage.getItem(`displayCurrency_${userProfile.username}`) || null;

    // Currency rates relative to USD (approximate, hardcoded)
    const RATES = { '$': 1, '€': 0.92, '£': 0.79, '₹': 83.2, '¥': 156.5 };
    const CURRENCY_LABEL = { '$': 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR', '¥': 'JPY' };
    const convertAmount = (amt, from, to) => +(amt * (RATES[to] / RATES[from])).toFixed(2);


    const tableBody = document.getElementById('transactionTableBody');
    const trashTableBody = document.getElementById('trashTableBody');
    const trashEmptyState = document.getElementById('trashEmptyState');
    const trashCountEl = document.getElementById('trashCount');
    const balanceEl = document.getElementById('displayBalance');
    const incomeEl = document.getElementById('displayIncome');
    const expenseEl = document.getElementById('displayExpense');
    const countEl = document.getElementById('displayCount');
    const typeFilter = document.getElementById('typeFilter');

    const topbarName = document.getElementById('topbarName');
    const settingsForm = document.getElementById('settingsForm');
    const settingNameInput = document.getElementById('settingName');
    const settingCurrencyInput = document.getElementById('settingCurrency');

    const modal = document.getElementById('transactionModal');
    const addBtn = document.getElementById('openAddModalBtn');
    const form = document.getElementById('transactionForm');
    const modalTitle = document.getElementById('modalTitle');
    const searchInput = document.getElementById('searchInput');

    // Logout
    document.getElementById('logoutBtn').addEventListener('click', () => {
        localStorage.removeItem('user');
        window.location.replace('login.html');
    });

    // Generic modal close
    document.querySelectorAll('[data-close]').forEach(el => {
        el.addEventListener('click', () => {
            document.getElementById(el.dataset.close).classList.remove('active');
        });
    });
    window.addEventListener('click', (e) => {
        document.querySelectorAll('.modal.active').forEach(m => { if (e.target === m) m.classList.remove('active'); });
    });

    function initProfile() {
        topbarName.innerText = userProfile.username;
        settingNameInput.value = userProfile.username;
        settingCurrencyInput.value = userProfile.currency || '$';
    }
    initProfile();

    const generateID = () => Date.now() + Math.floor(Math.random() * 1000);

    function persist() {
        localStorage.setItem(storageKey, JSON.stringify(transactions));
        localStorage.setItem(trashKey, JSON.stringify(trash));
    }

    function fmt(amount, signedType) {
        const cur = userProfile.currency || '$';
        const sign = signedType === 'income' ? '+' : (signedType === 'expense' ? '-' : '');
        const main = `${sign}${cur}${Math.abs(amount).toFixed(2)}`;
        if (displayCurrency && displayCurrency !== cur) {
            const conv = convertAmount(Math.abs(amount), cur, displayCurrency);
            return `${main}<span class="converted-amount">≈ ${sign}${displayCurrency}${conv.toFixed(2)}</span>`;
        }
        return main;
    }

    function updateUI(dataToRender = transactions) {
        tableBody.innerHTML = '';
        let totalIncome = 0, totalExpense = 0;

        // totals come from full list, not filtered view
        transactions.forEach(tx => {
            if (tx.type === 'income') totalIncome += tx.amount;
            else totalExpense += tx.amount;
        });

        if (dataToRender.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="5" class="empty-state" style="padding:30px;"><i class="fa-regular fa-folder-open"></i>No transactions yet.</td>`;
            tableBody.appendChild(tr);
        } else {
            dataToRender.forEach(tx => {
                const colorClass = tx.type === 'income' ? 'text-green' : 'text-red';
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${tx.date}</td>
                    <td><strong>${escapeHtml(tx.description)}</strong></td>
                    <td><span class="tag">${escapeHtml(tx.category)}</span></td>
                    <td class="${colorClass}">${fmt(tx.amount, tx.type)}</td>
                    <td>
                        <button class="action-btn btn-edit" onclick="editTransaction(${tx.id})" title="Edit"><i class="fa-solid fa-pen"></i></button>
                        <button class="action-btn btn-delete" onclick="trashTransaction(${tx.id})" title="Move to Trash"><i class="fa-solid fa-trash"></i></button>
                    </td>`;
                tableBody.appendChild(tr);
            });
        }

        const balance = totalIncome - totalExpense;
        balanceEl.innerHTML = fmt(balance, balance < 0 ? 'expense' : '');
        incomeEl.innerHTML = fmt(totalIncome, '');
        expenseEl.innerHTML = fmt(totalExpense, '');
        countEl.innerText = transactions.length;


        persist();
        updateChart();
        renderTrash();
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function renderTrash() {
        trashCountEl.innerText = trash.length;
        trashTableBody.innerHTML = '';
        if (trash.length === 0) {
            trashEmptyState.style.display = 'block';
            return;
        }
        trashEmptyState.style.display = 'none';
        trash.forEach(tx => {
            const colorClass = tx.type === 'income' ? 'text-green' : 'text-red';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${tx.date}</td>
                <td><strong>${escapeHtml(tx.description)}</strong></td>
                <td><span class="tag">${escapeHtml(tx.category)}</span></td>
                <td class="${colorClass}">${fmt(tx.amount, tx.type)}</td>
                <td style="color:var(--text-muted); font-size:12px;">${tx.deletedAt || '—'}</td>
                <td>
                    <button class="action-btn btn-restore" onclick="restoreTransaction(${tx.id})" title="Restore"><i class="fa-solid fa-rotate-left"></i></button>
                    <button class="action-btn btn-delete" onclick="askPermanentDelete(${tx.id})" title="Delete Forever"><i class="fa-solid fa-xmark"></i></button>
                </td>`;
            trashTableBody.appendChild(tr);
        });
    }

    // Add / Edit
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('txId').value;
        const newTx = {
            id: id ? parseInt(id) : generateID(),
            type: document.getElementById('txType').value,
            description: document.getElementById('txDescription').value,
            amount: parseFloat(document.getElementById('txAmount').value),
            date: document.getElementById('txDate').value,
            category: document.getElementById('txCategory').value
        };
        if (id) transactions = transactions.map(tx => tx.id === newTx.id ? newTx : tx);
        else transactions.push(newTx);
        transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
        closeModal();
        updateUI();
    });

    // Soft delete -> trash
    window.trashTransaction = (id) => {
        const tx = transactions.find(t => t.id === id);
        if (!tx) return;
        tx.deletedAt = new Date().toISOString().split('T')[0];
        trash.unshift(tx);
        transactions = transactions.filter(t => t.id !== id);
        updateUI();
    };

    window.restoreTransaction = (id) => {
        const tx = trash.find(t => t.id === id);
        if (!tx) return;
        delete tx.deletedAt;
        trash = trash.filter(t => t.id !== id);
        transactions.push(tx);
        transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
        updateUI();
    };

    // Permanent delete with warning
    const confirmDeleteModal = document.getElementById('confirmDeleteModal');
    const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
    let pendingDelete = null; // {type: 'one'|'all', id?}

    window.askPermanentDelete = (id) => {
        pendingDelete = { type: 'one', id };
        confirmDeleteModal.classList.add('active');
    };
    document.getElementById('emptyTrashBtn').addEventListener('click', () => {
        if (trash.length === 0) return;
        pendingDelete = { type: 'all' };
        confirmDeleteModal.classList.add('active');
    });
    confirmDeleteBtn.addEventListener('click', () => {
        if (!pendingDelete) return;
        if (pendingDelete.type === 'all') trash = [];
        else trash = trash.filter(t => t.id !== pendingDelete.id);
        pendingDelete = null;
        confirmDeleteModal.classList.remove('active');
        updateUI();
    });

    window.editTransaction = (id) => {
        const tx = transactions.find(t => t.id === id);
        if (!tx) return;
        document.getElementById('txId').value = tx.id;
        document.getElementById('txType').value = tx.type;
        document.getElementById('txDescription').value = tx.description;
        document.getElementById('txAmount').value = tx.amount;
        document.getElementById('txDate').value = tx.date;
        document.getElementById('txCategory').value = tx.category;
        modalTitle.innerText = "Edit Transaction";
        modal.classList.add('active');
    };

    // Settings
    settingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const newName = settingNameInput.value.trim();
        const newCurrency = settingCurrencyInput.value;

        if (newName !== userProfile.username) {
            const newStorageKey = `transactions_${newName}`;
            const newTrashKey = `trash_${newName}`;
            localStorage.setItem(newStorageKey, JSON.stringify(transactions));
            localStorage.setItem(newTrashKey, JSON.stringify(trash));
            localStorage.removeItem(storageKey);
            localStorage.removeItem(trashKey);
            storageKey = newStorageKey;
            trashKey = newTrashKey;
        }
        userProfile = { username: newName, currency: newCurrency };
        localStorage.setItem('user', JSON.stringify(userProfile));
        // If new primary matches the active display currency, drop the overlay.
        if (displayCurrency === newCurrency) {
            displayCurrency = null;
            localStorage.removeItem(`displayCurrency_${newName}`);
        }
        if (typeof syncClearBtn === 'function') syncClearBtn();
        initProfile();
        updateUI();
        alert('Settings saved successfully!');
    });

    // Modal helpers
    const openModal = () => {
        form.reset();
        document.getElementById('txId').value = '';
        document.getElementById('txDate').valueAsDate = new Date();
        modalTitle.innerText = "Add Transaction";
        modal.classList.add('active');
    };
    const closeModal = () => modal.classList.remove('active');
    addBtn.addEventListener('click', openModal);

    // Reset all
    document.getElementById('resetDataBtn').addEventListener('click', () => {
        if (confirm('WARNING: This will delete all your transactions AND empty the trash permanently. Continue?')) {
            transactions = [];
            trash = [];
            updateUI();
        }
    });

    // ==== Bar cash flow chart ====
    function updateChart() {
        const ctx = document.getElementById('cashFlowChart').getContext('2d');
        if (myChart) myChart.destroy();

        // group by date
        const map = {};
        transactions.forEach(tx => {
            if (!map[tx.date]) map[tx.date] = { income: 0, expense: 0 };
            map[tx.date][tx.type] += tx.amount;
        });
        const labels = Object.keys(map).sort();
        const incomeData = labels.map(d => map[d].income || 0);
        const expenseData = labels.map(d => map[d].expense || 0);

        const isDark = document.body.classList.contains('dark-theme');
        const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(27,42,78,0.06)';
        const tickColor = isDark ? '#9aa1b8' : '#7b8094';

        myChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels.length ? labels : ['No data'],
                datasets: [
                    {
                        label: 'Income',
                        data: labels.length ? incomeData : [0],
                        backgroundColor: 'rgba(42, 140, 140, 0.85)',
                        hoverBackgroundColor: '#2a8c8c',
                        borderRadius: 6, borderSkipped: false,
                        barPercentage: 0.7, categoryPercentage: 0.6
                    },
                    {
                        label: 'Expenses',
                        data: labels.length ? expenseData : [0],
                        backgroundColor: 'rgba(177, 72, 72, 0.85)',
                        hoverBackgroundColor: '#b14848',
                        borderRadius: 6, borderSkipped: false,
                        barPercentage: 0.7, categoryPercentage: 0.6
                    }
                ]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                scales: {
                    y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor } },
                    x: { grid: { display: false }, ticks: { color: tickColor } }
                },
                plugins: {
                    legend: { position: 'top', labels: { color: tickColor, usePointStyle: true, padding: 16 } },
                    tooltip: {
                        backgroundColor: isDark ? '#1d2440' : '#1b2a4e',
                        titleColor: '#fff', bodyColor: '#fff', borderRadius: 8, padding: 10
                    }
                }
            }
        });
    }


    // Dark mode
    const darkModeToggle = document.getElementById('darkModeToggle');
    if (localStorage.getItem('theme') === 'dark') {
        document.body.classList.add('dark-theme');
        darkModeToggle.checked = true;
    }
    darkModeToggle.addEventListener('change', (e) => {
        document.body.classList.toggle('dark-theme', e.target.checked);
        localStorage.setItem('theme', e.target.checked ? 'dark' : 'light');
        updateChart();
    });

    // Nav
    const navItems = document.querySelectorAll('.nav-menu .nav-item[data-target]');
    const views = document.querySelectorAll('.view-section');
    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            navItems.forEach(n => n.classList.remove('active'));
            item.classList.add('active');
            views.forEach(v => v.classList.remove('active'));
            document.getElementById(item.getAttribute('data-target')).classList.add('active');
        });
    });

    // Filters
    function applyFilters() {
        const term = searchInput.value.toLowerCase();
        const filterType = typeFilter.value;
        const filtered = transactions.filter(tx => {
            const matchesSearch = tx.description.toLowerCase().includes(term) || tx.category.toLowerCase().includes(term);
            const matchesType = (filterType === 'all') || (tx.type === filterType);
            return matchesSearch && matchesType;
        });
        updateUI(filtered);
    }
    searchInput.addEventListener('input', applyFilters);
    typeFilter.addEventListener('change', applyFilters);


    // ==== Currency converter (display-only secondary currency) ====
    const convertModal = document.getElementById('convertModal');
    const convertFromInput = document.getElementById('convertFrom');
    const convertToSelect = document.getElementById('convertTo');
    const rateHint = document.getElementById('rateHint');
    const confirmConvertBtn = document.getElementById('confirmConvertBtn');
    const clearConvertBtn = document.getElementById('clearConvertBtn');
    confirmConvertBtn.innerText = 'Show Conversion';

    function refreshRateHint() {
        const from = userProfile.currency || '$';
        const to = convertToSelect.value;
        const rate = RATES[to] / RATES[from];
        rateHint.innerText = `Rate: 1 ${CURRENCY_LABEL[from]} ≈ ${rate.toFixed(4)} ${CURRENCY_LABEL[to]}`;
    }
    function syncClearBtn() {
        clearConvertBtn.style.display = displayCurrency && displayCurrency !== (userProfile.currency || '$') ? 'flex' : 'none';
    }
    convertToSelect.addEventListener('change', refreshRateHint);

    document.getElementById('convertCurrencyBtn').addEventListener('click', () => {
        const from = userProfile.currency || '$';
        convertFromInput.value = `${CURRENCY_LABEL[from]} (${from})`;
        convertToSelect.value = displayCurrency && displayCurrency !== from ? displayCurrency : from;
        refreshRateHint();
        convertModal.classList.add('active');
    });

    confirmConvertBtn.addEventListener('click', () => {
        const from = userProfile.currency || '$';
        const to = convertToSelect.value;
        if (from === to) {
            displayCurrency = null;
            localStorage.removeItem(`displayCurrency_${userProfile.username}`);
        } else {
            displayCurrency = to;
            localStorage.setItem(`displayCurrency_${userProfile.username}`, to);
        }
        convertModal.classList.remove('active');
        syncClearBtn();
        updateUI();
    });

    clearConvertBtn.addEventListener('click', () => {
        displayCurrency = null;
        localStorage.removeItem(`displayCurrency_${userProfile.username}`);
        syncClearBtn();
        updateUI();
    });

    syncClearBtn();

    updateUI();
});
