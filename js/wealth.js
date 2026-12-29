(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { MONTH_NAMES, PAYMENT_METHODS } = Finanzas.CONSTANTS;
    const { formatCOP, parseClean, formatInput, escapeHTML, toDateInputValue } = Finanzas.utils;
    const { getMonthSummary } = Finanzas.storage;
    const { showToast, showConfirm } = Finanzas.ui;

    const WALLET_NAMES = PAYMENT_METHODS.filter(p => p !== 'Tarjeta Crédito');

    let getState = () => null;
    let getCurrentDate = () => new Date();
    let onStateChanged = () => {};

    let debtTab = 'owe'; // 'owe' | 'owed'
    let debtStrategy = 'snowball'; // 'snowball' | 'avalanche'
    let activeDebtPayId = null;
    let activeGoalContribId = null;
    let annualYear = new Date().getFullYear();
    let pinEntryBuffer = '';

    function daysUntilDateStr(dateStr) {
        if (!dateStr) return null;
        const parts = dateStr.split('-').map(Number);
        if (parts.length !== 3) return null;
        const target = new Date(parts[0], parts[1] - 1, parts[2]);
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.round((target - today) / 86400000);
    }

    function daysUntilDayOfMonth(dayNum) {
        const d = Number(dayNum);
        if (!d || d < 1 || d > 31) return null;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        let target = new Date(now.getFullYear(), now.getMonth(), Math.min(d, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()));
        if (target < today) {
            const nextMonthDays = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
            target = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(d, nextMonthDays));
        }
        return Math.round((target - today) / 86400000);
    }

    // =========================================
    // 1. ALERTAS DE VENCIMIENTO
    // =========================================
    function renderReminders() {
        const state = getState();
        const banner = document.getElementById('reminders-banner');
        const badge = document.getElementById('badge-debts-count');
        if (!state) return;

        const debts = state.debts || [];
        const activeOweCount = debts.filter(d => d.type === 'owe' && d.paid < d.total).length;
        if (badge) {
            badge.innerText = activeOweCount > 0 ? String(activeOweCount) : '';
            badge.classList.toggle('hidden', activeOweCount === 0);
        }

        if (!banner) return;
        const alerts = [];

        debts.forEach(d => {
            if (d.paid >= d.total || !d.dueDate) return;
            const days = daysUntilDateStr(d.dueDate);
            if (days !== null && days <= 3) {
                const status = days < 0 ? `vencida hace ${Math.abs(days)}d` : days === 0 ? 'vence HOY' : `vence en ${days}d`;
                alerts.push({
                    target: 'debts',
                    text: `${d.type === 'owe' ? '💸' : '🤝'} ${d.name} ($ ${formatCOP(d.total - d.paid)}) — ${status}`
                });
            }
        });

        const cc = state.creditCard || { limit: 0, cutDay: 15, payDay: 30 };
        const summary = getMonthSummary(state, getCurrentDate());
        const ccSpent = summary.byPaymentMethod['Tarjeta Crédito'] || 0;
        if (cc.limit > 0 && ccSpent > 0) {
            const ccDays = daysUntilDayOfMonth(cc.payDay);
            if (ccDays !== null && ccDays <= 3) {
                alerts.push({
                    target: 'wallets',
                    text: `💳 Pago Tarjeta Crédito ($ ${formatCOP(ccSpent)}) — ${ccDays === 0 ? 'HOY' : `en ${ccDays}d`}`
                });
            }
        }

        // Alertas de topes por subcategoría (>= 80%)
        Object.entries(state.subLimits || {}).forEach(([sub, limit]) => {
            if (!limit || limit <= 0) return;
            const spent = summary.bySubcategory[sub] || 0;
            const pct = Math.round((spent / limit) * 100);
            if (pct >= 80) {
                alerts.push({
                    target: 'sublimits',
                    text: `🎯 Tope ${sub}: ${pct}% usado ($ ${formatCOP(spent)} / $ ${formatCOP(limit)})`
                });
            }
        });

        if (alerts.length === 0) {
            banner.classList.add('hidden');
            banner.innerHTML = '';
            return;
        }

        banner.classList.remove('hidden');
        banner.innerHTML = `
            <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3 space-y-1.5">
                <p class="text-[11px] font-bold uppercase text-amber-800 dark:text-amber-300">🔔 Recordatorios próximos</p>
                ${alerts
                    .map(a => `
                        <button type="button" data-reminder-target="${a.target}" class="w-full text-left text-xs font-medium text-amber-900 dark:text-amber-200 hover:underline block">
                            ${escapeHTML(a.text)}
                        </button>
                    `)
                    .join('')}
            </div>
        `;
    }

    // =========================================
    // 2. CONTROL DE DEUDAS (POR PAGAR / COBRAR)
    // =========================================
    function renderDebts() {
        const state = getState();
        const debts = state.debts || [];

        const oweTotal = debts.filter(d => d.type === 'owe').reduce((a, d) => a + Math.max(0, d.total - d.paid), 0);
        const owedTotal = debts.filter(d => d.type === 'owed').reduce((a, d) => a + Math.max(0, d.total - d.paid), 0);

        document.getElementById('debts-owe-total').innerText = `$ ${formatCOP(oweTotal)}`;
        document.getElementById('debts-owed-total').innerText = `$ ${formatCOP(owedTotal)}`;

        const tabOwe = document.getElementById('tab-debt-owe');
        const tabOwed = document.getElementById('tab-debt-owed');
        tabOwe.className = debtTab === 'owe'
            ? 'flex-1 py-2 rounded-lg text-xs font-bold bg-rose-600 text-white transition-colors'
            : 'flex-1 py-2 rounded-lg text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 transition-colors';
        tabOwed.className = debtTab === 'owed'
            ? 'flex-1 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white transition-colors'
            : 'flex-1 py-2 rounded-lg text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 transition-colors';

        const strategyBox = document.getElementById('debt-strategy-box');
        let list = debts.filter(d => d.type === debtTab);

        if (debtTab === 'owe') {
            strategyBox.classList.remove('hidden');
            const active = list.filter(d => d.paid < d.total);
            let recommended = null;
            if (active.length > 0) {
                const sorted = [...active].sort((a, b) =>
                    debtStrategy === 'avalanche'
                        ? (b.interestRate || 0) - (a.interestRate || 0) || (a.total - a.paid) - (b.total - b.paid)
                        : (a.total - a.paid) - (b.total - b.paid)
                );
                recommended = sorted[0];
                list = [...sorted, ...list.filter(d => d.paid >= d.total)];
            }
            const recEl = document.getElementById('debt-strategy-rec');
            recEl.innerHTML = recommended
                ? `Prioridad (${debtStrategy === 'snowball' ? '❄️ Bola de nieve' : '🏔️ Avalancha'}): <strong>${escapeHTML(recommended.name)}</strong> — restan $ ${formatCOP(recommended.total - recommended.paid)}${recommended.interestRate ? ` (${recommended.interestRate}% int.)` : ''}.`
                : '¡Libre de deudas pendientes! 🎉';
        } else {
            strategyBox.classList.add('hidden');
        }

        const listEl = document.getElementById('debts-list-ui');
        if (list.length === 0) {
            listEl.innerHTML = `<p class="text-center text-xs text-gray-400 py-6">${debtTab === 'owe' ? 'No tienes deudas registradas.' : 'Nadie te debe dinero registrado.'}</p>`;
            return;
        }

        listEl.innerHTML = list
            .map(d => {
                const rem = Math.max(0, d.total - d.paid);
                const pct = d.total > 0 ? Math.min(100, Math.round((d.paid / d.total) * 100)) : 100;
                const isPaid = rem === 0;
                const days = d.dueDate ? daysUntilDateStr(d.dueDate) : null;
                let dueBadge = '';
                if (!isPaid && days !== null) {
                    const cls = days < 0 ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' : days <= 3 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-slate-400';
                    dueBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${cls}">${days < 0 ? `Vencida ${Math.abs(days)}d` : days === 0 ? 'Vence hoy' : `En ${days}d`}</span>`;
                }

                const payments = Array.isArray(d.payments) ? d.payments : [];
                const formatShortDate = (iso) => {
                    if (!iso) return '';
                    const parts = iso.slice(0, 10).split('-');
                    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
                };

                const datesLine = [
                    d.startDate ? `Inicio: ${formatShortDate(d.startDate)}` : '',
                    d.dueDate ? `Límite: ${formatShortDate(d.dueDate)}` : '',
                    isPaid && d.completedDate
                        ? `✅ Finalizada: ${formatShortDate(d.completedDate)}`
                        : (d.lastPaymentDate ? `Últ. abono: ${formatShortDate(d.lastPaymentDate)}` : '')
                ].filter(Boolean).join(' · ');

                const paymentsHtml = payments.length > 0
                    ? `
                        <details class="pt-1.5 border-t border-gray-200/70 dark:border-slate-700/70">
                            <summary class="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer select-none">
                                📜 Historial de abonos (${payments.length})
                            </summary>
                            <div class="mt-1.5 space-y-1 max-h-32 overflow-y-auto custom-scrollbar">
                                ${payments.map(p => `
                                    <div class="flex justify-between items-center text-[10px] bg-white dark:bg-slate-900/70 px-2 py-1 rounded-lg">
                                        <span class="text-gray-500 dark:text-slate-400">${formatShortDate(p.date)} · ${escapeHTML(p.method || 'Efectivo')}</span>
                                        <span class="font-mono font-bold text-emerald-600 dark:text-emerald-400">+ $ ${formatCOP(p.amount)}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </details>
                    `
                    : '';

                return `
                    <div class="bg-gray-50 dark:bg-slate-800/60 rounded-xl p-3.5 border border-gray-200 dark:border-slate-700/70 space-y-2">
                        <div class="flex justify-between items-start gap-2">
                            <div class="min-w-0">
                                <p class="text-xs font-bold text-gray-800 dark:text-white truncate">${isPaid ? '✅ ' : ''}${escapeHTML(d.name)}</p>
                                <div class="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-gray-400">
                                    <span>Total: $ ${formatCOP(d.total)}</span>
                                    ${d.interestRate ? `<span>· ${d.interestRate}% int.</span>` : ''}
                                    ${dueBadge}
                                </div>
                                ${datesLine ? `<p class="text-[10px] text-gray-500 dark:text-slate-400 mt-1">${datesLine}</p>` : ''}
                            </div>
                            <div class="flex items-center gap-1 shrink-0">
                                ${!isPaid ? `<button type="button" data-pay-debt="${d.id}" class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold">+ Abono</button>` : ''}
                                <button type="button" data-del-debt="${d.id}" class="p-1 text-gray-400 hover:text-rose-500 text-xs">🗑️</button>
                            </div>
                        </div>
                        <div class="h-1.5 w-full bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div class="h-full transition-all duration-500 ${isPaid ? 'bg-emerald-500' : (d.type === 'owe' ? 'bg-rose-500' : 'bg-emerald-500')}" style="width: ${pct}%"></div>
                        </div>
                        <div class="flex justify-between text-[11px] font-mono">
                            <span class="text-gray-500 dark:text-slate-400">Pagado: $ ${formatCOP(d.paid)} (${pct}%)</span>
                            <span class="font-bold ${isPaid ? 'text-emerald-500' : 'text-gray-800 dark:text-white'}">Resta: $ ${formatCOP(rem)}</span>
                        </div>
                        ${paymentsHtml}
                    </div>
                `;
            })
            .join('');
    }

    function addDebt() {
        const state = getState();
        const name = document.getElementById('debt-name').value.trim();
        const total = parseClean(document.getElementById('debt-total').value);
        const interestRate = parseFloat(document.getElementById('debt-interest').value) || 0;
        const startDate = document.getElementById('debt-start').value || toDateInputValue(new Date());
        const dueDate = document.getElementById('debt-due').value;

        if (!name || total <= 0) {
            showToast('Escribe el nombre y el monto total de la deuda.', { type: 'warning' });
            return;
        }

        if (!state.debts) state.debts = [];
        state.debts.unshift({
            id: Date.now(),
            type: debtTab,
            name,
            total,
            paid: 0,
            interestRate: Math.max(0, interestRate),
            startDate,
            dueDate,
            lastPaymentDate: '',
            completedDate: '',
            payments: []
        });

        document.getElementById('debt-name').value = '';
        document.getElementById('debt-total').value = '';
        document.getElementById('debt-interest').value = '';
        document.getElementById('debt-start').value = toDateInputValue(new Date());
        document.getElementById('debt-due').value = '';

        onStateChanged();
        renderDebts();
        showToast(debtTab === 'owe' ? 'Deuda registrada.' : 'Cuenta por cobrar registrada.', { type: 'success' });
    }

    function openDebtPayModal(id) {
        const debt = (getState().debts || []).find(d => d.id === id);
        if (!debt) return;
        activeDebtPayId = id;
        const rem = Math.max(0, debt.total - debt.paid);
        document.getElementById('debt-pay-title').innerText = `Abono a: ${debt.name}`;
        document.getElementById('debt-pay-sub').innerText = `Saldo pendiente: $ ${formatCOP(rem)}`;
        document.getElementById('debt-pay-amount').value = formatCOP(rem);
        document.getElementById('debt-pay-date').value = toDateInputValue(new Date());
        document.getElementById('modal-debt-pay').classList.remove('hidden');
    }

    function confirmDebtPayment() {
        const state = getState();
        const debt = (state.debts || []).find(d => d.id === activeDebtPayId);
        if (!debt) return;

        const amount = parseClean(document.getElementById('debt-pay-amount').value);
        const paymentMethod = document.getElementById('debt-pay-method').value || 'Efectivo';
        const payDateStr = document.getElementById('debt-pay-date').value || toDateInputValue(new Date());
        const createTx = document.getElementById('debt-pay-create-tx').checked;

        if (amount <= 0) {
            showToast('Ingresa un monto válido para el abono.', { type: 'warning' });
            return;
        }

        debt.paid = Math.min(debt.total, debt.paid + amount);
        debt.lastPaymentDate = payDateStr;
        if (!Array.isArray(debt.payments)) debt.payments = [];
        debt.payments.unshift({
            id: Date.now(),
            date: payDateStr,
            amount,
            method: paymentMethod
        });
        if (debt.paid >= debt.total) {
            debt.completedDate = payDateStr;
        }

        if (createTx) {
            const isOwe = debt.type === 'owe';
            const parts = payDateStr.split('-').map(Number);
            const txDate = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
            state.transactions.unshift({
                id: Date.now(),
                date: txDate.toISOString(),
                name: `${isOwe ? 'Abono deuda' : 'Cobro préstamo'}: ${debt.name}`,
                baseAmount: amount,
                amount,
                category: isOwe ? 'needs' : 'extra',
                subcategory: isOwe ? 'Deudas' : 'Ingreso / Ventas',
                paymentMethod,
                note: debt.paid >= debt.total ? 'Deuda finalizada' : `Saldo restante: $ ${formatCOP(Math.max(0, debt.total - debt.paid))}`,
                receipt: '',
                tax: 0,
                taxRate: 0
            });
        }

        document.getElementById('modal-debt-pay').classList.add('hidden');
        activeDebtPayId = null;
        onStateChanged();
        renderDebts();
        showToast(debt.paid >= debt.total ? '🎉 ¡Deuda finalizada y registrada!' : 'Abono registrado en el historial.', { type: 'success' });
    }

    // =========================================
    // 3. METAS DE AHORRO (BOLSILLOS)
    // =========================================
    function renderGoals() {
        const state = getState();
        const goals = state.goals || [];
        const listEl = document.getElementById('goals-list-ui');

        if (goals.length === 0) {
            listEl.innerHTML = '<p class="text-center text-xs text-gray-400 py-6">Aún no tienes metas de ahorro. Crea tu primer bolsillo arriba.</p>';
            return;
        }

        listEl.innerHTML = goals
            .map(g => {
                const rem = Math.max(0, g.target - g.saved);
                const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 100;
                const done = rem === 0;

                let paceHtml = '';
                if (!done && g.deadline) {
                    const days = daysUntilDateStr(g.deadline);
                    if (days !== null && days > 0) {
                        const weeks = Math.max(1, Math.ceil(days / 7));
                        const perWeek = Math.ceil(rem / weeks);
                        paceHtml = `<p class="text-[10px] text-indigo-600 dark:text-indigo-300 font-semibold">📅 Faltan ${days} días · Ahorra ~$ ${formatCOP(perWeek)} / semana</p>`;
                    } else if (days !== null && days <= 0) {
                        paceHtml = `<p class="text-[10px] text-amber-500 font-semibold">⏰ Fecha meta alcanzada</p>`;
                    }
                }

                return `
                    <div class="bg-gray-50 dark:bg-slate-800/60 rounded-xl p-3.5 border border-gray-200 dark:border-slate-700/70 space-y-2">
                        <div class="flex justify-between items-start gap-2">
                            <div class="min-w-0">
                                <p class="text-xs font-bold text-gray-800 dark:text-white truncate">${done ? '🏆 ' : '🎯 '}${escapeHTML(g.name)}</p>
                                <p class="text-[10px] text-gray-400">Meta: $ ${formatCOP(g.target)}</p>
                            </div>
                            <div class="flex items-center gap-1 shrink-0">
                                ${!done ? `<button type="button" data-contrib-goal="${g.id}" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold">+ Aportar</button>` : ''}
                                <button type="button" data-del-goal="${g.id}" class="p-1 text-gray-400 hover:text-rose-500 text-xs">🗑️</button>
                            </div>
                        </div>
                        <div class="h-2 w-full bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div class="h-full transition-all duration-500 bg-emerald-500" style="width: ${pct}%"></div>
                        </div>
                        <div class="flex justify-between text-[11px] font-mono">
                            <span class="text-emerald-600 dark:text-emerald-400 font-bold">$ ${formatCOP(g.saved)} (${pct}%)</span>
                            <span class="text-gray-500 dark:text-slate-400">Falta: $ ${formatCOP(rem)}</span>
                        </div>
                        ${paceHtml}
                    </div>
                `;
            })
            .join('');
    }

    function addGoal() {
        const state = getState();
        const name = document.getElementById('goal-name').value.trim();
        const target = parseClean(document.getElementById('goal-target').value);
        const deadline = document.getElementById('goal-deadline').value;

        if (!name || target <= 0) {
            showToast('Escribe un nombre y un monto objetivo.', { type: 'warning' });
            return;
        }

        if (!state.goals) state.goals = [];
        state.goals.unshift({ id: Date.now(), name, target, saved: 0, deadline });

        document.getElementById('goal-name').value = '';
        document.getElementById('goal-target').value = '';
        document.getElementById('goal-deadline').value = '';
        onStateChanged();
        renderGoals();
        showToast('Meta de ahorro creada.', { type: 'success' });
    }

    function openGoalContribModal(id) {
        const goal = (getState().goals || []).find(g => g.id === id);
        if (!goal) return;
        activeGoalContribId = id;
        document.getElementById('goal-contrib-title').innerText = `Aportar a: ${goal.name}`;
        document.getElementById('goal-contrib-amount').value = '';
        document.getElementById('modal-goal-contrib').classList.remove('hidden');
    }

    function confirmGoalContribution() {
        const state = getState();
        const goal = (state.goals || []).find(g => g.id === activeGoalContribId);
        if (!goal) return;

        const amount = parseClean(document.getElementById('goal-contrib-amount').value);
        const paymentMethod = document.getElementById('goal-contrib-method').value || 'Nequi / Daviplata';
        const createTx = document.getElementById('goal-contrib-create-tx').checked;

        if (amount <= 0) {
            showToast('Ingresa un monto válido.', { type: 'warning' });
            return;
        }

        goal.saved += amount;

        if (createTx) {
            state.transactions.unshift({
                id: Date.now(),
                date: new Date().toISOString(),
                name: `Ahorro meta: ${goal.name}`,
                baseAmount: amount,
                amount,
                category: 'savings',
                subcategory: 'Ahorro / Inversión',
                paymentMethod,
                note: `Progreso: $ ${formatCOP(goal.saved)} / $ ${formatCOP(goal.target)}`,
                receipt: '',
                tax: 0,
                taxRate: 0
            });
        }

        document.getElementById('modal-goal-contrib').classList.add('hidden');
        activeGoalContribId = null;
        onStateChanged();
        renderGoals();
        showToast('Aporte registrado en tu meta.', { type: 'success' });
    }

    // =========================================
    // 4. BILLETERAS, TRANSFERENCIAS Y TARJETA DE CRÉDITO
    // =========================================
    function computeWalletBalances(state) {
        const balances = {};
        const adjustments = state.walletAdjustments || {};
        WALLET_NAMES.forEach(w => {
            balances[w] = Number(adjustments[w]) || 0;
        });

        (state.transactions || []).forEach(t => {
            const pm = t.paymentMethod || 'Efectivo';
            if (!(pm in balances)) return;
            if (t.category === 'extra') balances[pm] += t.amount;
            else balances[pm] -= t.amount;
        });

        (state.transfers || []).forEach(tr => {
            if (tr.from in balances) balances[tr.from] -= tr.amount;
            if (tr.to in balances) balances[tr.to] += tr.amount;
        });

        return balances;
    }

    function renderWalletsAndCredit() {
        const state = getState();
        const balances = computeWalletBalances(state);
        const listEl = document.getElementById('wallets-list-ui');
        const totalLiquid = Object.values(balances).reduce((a, b) => a + b, 0);

        document.getElementById('wallets-total-liquid').innerText = `$ ${formatCOP(totalLiquid)}`;

        listEl.innerHTML = WALLET_NAMES.map(w => `
            <div class="flex justify-between items-center bg-gray-50 dark:bg-slate-800/60 px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700/70">
                <div>
                    <p class="text-xs font-bold text-gray-800 dark:text-white">${escapeHTML(w)}</p>
                    <p class="text-[10px] text-gray-400">Base inicial: $ ${formatCOP((state.walletAdjustments && state.walletAdjustments[w]) || 0)}</p>
                </div>
                <span class="font-mono text-sm font-bold ${balances[w] < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}">
                    ${balances[w] < 0 ? '-' : ''}$ ${formatCOP(Math.abs(balances[w]))}
                </span>
            </div>
        `).join('');

        // Tarjeta de Crédito
        const cc = state.creditCard || { limit: 0, cutDay: 15, payDay: 30 };
        const summary = getMonthSummary(state, getCurrentDate());
        const ccSpent = summary.byPaymentMethod['Tarjeta Crédito'] || 0;
        const ccAvail = Math.max(0, (cc.limit || 0) - ccSpent);
        const ccPct = cc.limit > 0 ? Math.min(100, Math.round((ccSpent / cc.limit) * 100)) : 0;
        const ccDays = daysUntilDayOfMonth(cc.payDay);

        document.getElementById('cc-limit-input').value = cc.limit ? formatCOP(cc.limit) : '';
        document.getElementById('cc-cut-day').value = cc.cutDay || 15;
        document.getElementById('cc-pay-day').value = cc.payDay || 30;
        document.getElementById('cc-summary-box').innerHTML = `
            <div class="flex justify-between text-xs font-bold">
                <span class="text-gray-600 dark:text-slate-300">Usado este mes: <span class="font-mono text-rose-500">$ ${formatCOP(ccSpent)}</span></span>
                <span class="text-gray-600 dark:text-slate-300">Cupo disp: <span class="font-mono text-emerald-500">$ ${formatCOP(ccAvail)}</span></span>
            </div>
            <div class="h-2 w-full bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                <div class="h-full ${ccPct > 80 ? 'bg-rose-500' : 'bg-indigo-500'}" style="width: ${ccPct}%"></div>
            </div>
            <p class="text-[10px] text-gray-400">Corte día ${cc.cutDay || 15} · Pago día ${cc.payDay || 30}${ccDays !== null ? ` (en ${ccDays} día(s))` : ''}</p>
        `;
    }

    function executeTransfer() {
        const state = getState();
        const from = document.getElementById('transfer-from').value;
        const to = document.getElementById('transfer-to').value;
        const amount = parseClean(document.getElementById('transfer-amount').value);

        if (from === to) {
            showToast('Elige dos cuentas diferentes para transferir.', { type: 'warning' });
            return;
        }
        if (amount <= 0) {
            showToast('Ingresa un monto mayor a 0.', { type: 'warning' });
            return;
        }

        if (!state.transfers) state.transfers = [];
        state.transfers.unshift({ id: Date.now(), date: new Date().toISOString(), from, to, amount });
        document.getElementById('transfer-amount').value = '';
        onStateChanged();
        renderWalletsAndCredit();
        showToast(`Transferencia de $ ${formatCOP(amount)} (${from} → ${to}) registrada.`, { type: 'success' });
    }

    function saveWalletAdjustment() {
        const state = getState();
        const wallet = document.getElementById('wallet-adjust-select').value;
        const amount = parseClean(document.getElementById('wallet-adjust-amount').value);
        if (!state.walletAdjustments) state.walletAdjustments = {};
        state.walletAdjustments[wallet] = amount;
        document.getElementById('wallet-adjust-amount').value = '';
        onStateChanged();
        renderWalletsAndCredit();
        showToast(`Saldo inicial de ${wallet} actualizado.`, { type: 'success' });
    }

    function saveCreditCardConfig() {
        const state = getState();
        const limit = parseClean(document.getElementById('cc-limit-input').value);
        const cutDay = Math.min(31, Math.max(1, parseInt(document.getElementById('cc-cut-day').value, 10) || 15));
        const payDay = Math.min(31, Math.max(1, parseInt(document.getElementById('cc-pay-day').value, 10) || 30));

        state.creditCard = { limit, cutDay, payDay };
        onStateChanged();
        renderWalletsAndCredit();
        showToast('Configuración de tarjeta guardada.', { type: 'success' });
    }

    // =========================================
    // 5. RESUMEN ANUAL (12 MESES)
    // =========================================
    function renderAnnualSummary() {
        const state = getState();
        document.getElementById('annual-year-display').innerText = String(annualYear);

        const monthsData = [];
        let yearIncome = 0;
        let yearSpent = 0;

        for (let m = 0; m < 12; m++) {
            const summary = getMonthSummary(state, new Date(annualYear, m, 1));
            yearIncome += summary.totalIncome;
            yearSpent += summary.totalSpent;
            monthsData.push({
                name: MONTH_NAMES[m].slice(0, 3),
                fullName: MONTH_NAMES[m],
                income: summary.totalIncome,
                spent: summary.totalSpent,
                net: summary.totalIncome - summary.totalSpent
            });
        }

        const yearNet = yearIncome - yearSpent;
        const maxVal = Math.max(...monthsData.flatMap(m => [m.income, m.spent]), 1);

        const activeMonths = monthsData.filter(m => m.income > 0 || m.spent > 0);
        const bestMonth = activeMonths.length ? [...activeMonths].sort((a, b) => b.net - a.net)[0] : null;
        const worstMonth = activeMonths.length ? [...activeMonths].sort((a, b) => b.spent - a.spent)[0] : null;

        document.getElementById('annual-kpis').innerHTML = `
            <div class="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/50 text-center">
                <p class="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400">Ingresos</p>
                <p class="font-mono text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-200 mt-0.5">$ ${formatCOP(yearIncome)}</p>
            </div>
            <div class="bg-rose-50 dark:bg-rose-950/30 p-3 rounded-xl border border-rose-200 dark:border-rose-800/50 text-center">
                <p class="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400">Gastos</p>
                <p class="font-mono text-xs sm:text-sm font-extrabold text-rose-700 dark:text-rose-200 mt-0.5">$ ${formatCOP(yearSpent)}</p>
            </div>
            <div class="bg-indigo-50 dark:bg-indigo-950/30 p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/50 text-center">
                <p class="text-[10px] uppercase font-bold text-indigo-600 dark:text-indigo-400">Balance Año</p>
                <p class="font-mono text-xs sm:text-sm font-extrabold ${yearNet >= 0 ? 'text-indigo-700 dark:text-indigo-200' : 'text-rose-500'} mt-0.5">${yearNet >= 0 ? '' : '-'}$ ${formatCOP(Math.abs(yearNet))}</p>
            </div>
        `;

        document.getElementById('annual-chart').innerHTML = monthsData
            .map(m => {
                const incH = m.income > 0 ? Math.max(8, Math.round((m.income / maxVal) * 100)) : 2;
                const spH = m.spent > 0 ? Math.max(8, Math.round((m.spent / maxVal) * 100)) : 2;
                return `
                    <div class="flex flex-col items-center gap-1 flex-1 min-w-0" title="${m.fullName}: Ingresos $${formatCOP(m.income)} / Gastos $${formatCOP(m.spent)}">
                        <div class="w-full h-28 flex items-end justify-center gap-0.5 bg-gray-100 dark:bg-slate-800/60 rounded-md p-0.5">
                            <div class="flex-1 rounded-sm bg-emerald-500 transition-all" style="height: ${incH}%"></div>
                            <div class="flex-1 rounded-sm bg-rose-500 transition-all" style="height: ${spH}%"></div>
                        </div>
                        <span class="text-[9px] font-bold text-gray-500 dark:text-slate-400">${m.name}</span>
                    </div>
                `;
            })
            .join('');

        document.getElementById('annual-highlights').innerHTML = activeMonths.length
            ? `
                <p class="text-xs text-gray-600 dark:text-slate-300">🏆 <strong>Mejor balance:</strong> ${bestMonth.fullName} (${bestMonth.net >= 0 ? '+' : '-'}$ ${formatCOP(Math.abs(bestMonth.net))})</p>
                <p class="text-xs text-gray-600 dark:text-slate-300">🔥 <strong>Mes con mayor gasto:</strong> ${worstMonth.fullName} ($ ${formatCOP(worstMonth.spent)})</p>
            `
            : '<p class="text-xs text-gray-400 text-center">Sin movimientos registrados en este año.</p>';
    }

    // =========================================
    // 6. PRIVACIDAD (👁️) Y PIN DE 4 DÍGITOS
    // =========================================
    function applyPrivacyUI() {
        const isPrivate = Boolean(getState().privacyMode);
        document.body.classList.toggle('privacy-mode', isPrivate);
        const btn = document.getElementById('btn-privacy');
        if (btn) {
            btn.innerText = isPrivate ? '🙈' : '👁️';
            btn.title = isPrivate ? 'Mostrar saldos' : 'Ocultar saldos (Privacidad)';
        }
    }

    function togglePrivacy() {
        const state = getState();
        state.privacyMode = !state.privacyMode;
        applyPrivacyUI();
        onStateChanged();
    }

    function updatePinConfigUI() {
        const hasPin = Boolean(getState().pinCode);
        const statusEl = document.getElementById('conf-pin-status');
        const btnEl = document.getElementById('btn-manage-pin');
        if (statusEl) statusEl.innerText = hasPin ? 'PIN de 4 dígitos activo' : 'Desactivado';
        if (btnEl) btnEl.innerText = hasPin ? 'Cambiar / Quitar' : 'Activar PIN';
    }

    function showPinLockIfEnabled(onUnlocked) {
        const pin = getState().pinCode;
        const lockEl = document.getElementById('pin-lock-screen');
        if (!pin || !lockEl) {
            onUnlocked();
            return;
        }

        pinEntryBuffer = '';
        updatePinDots();
        lockEl.classList.remove('hidden');
        lockEl.dataset.waiting = 'true';
        lockEl._onUnlocked = onUnlocked;
    }

    function updatePinDots() {
        document.querySelectorAll('#pin-dots .pin-dot').forEach((dot, idx) => {
            dot.classList.toggle('filled', idx < pinEntryBuffer.length);
        });
    }

    function handlePinKey(key) {
        const lockEl = document.getElementById('pin-lock-screen');
        if (!lockEl || lockEl.classList.contains('hidden')) return;

        if (key === 'del') {
            pinEntryBuffer = pinEntryBuffer.slice(0, -1);
            updatePinDots();
            return;
        }
        if (pinEntryBuffer.length >= 4) return;
        pinEntryBuffer += key;
        updatePinDots();

        if (pinEntryBuffer.length === 4) {
            if (pinEntryBuffer === getState().pinCode) {
                lockEl.classList.add('hidden');
                const cb = lockEl._onUnlocked;
                lockEl._onUnlocked = null;
                if (typeof cb === 'function') cb();
            } else {
                const dotsWrap = document.getElementById('pin-dots');
                dotsWrap.classList.add('pin-shake');
                setTimeout(() => {
                    dotsWrap.classList.remove('pin-shake');
                    pinEntryBuffer = '';
                    updatePinDots();
                }, 400);
            }
        }
    }

    function openPinSetupModal() {
        const hasPin = Boolean(getState().pinCode);
        document.getElementById('pin-new-input').value = '';
        document.getElementById('btn-remove-pin').classList.toggle('hidden', !hasPin);
        document.getElementById('modal-pin-setup').classList.remove('hidden');
    }

    function saveNewPin() {
        const val = document.getElementById('pin-new-input').value.replace(/\D/g, '');
        if (val.length !== 4) {
            showToast('El PIN debe tener exactamente 4 dígitos.', { type: 'warning' });
            return;
        }
        getState().pinCode = val;
        onStateChanged();
        updatePinConfigUI();
        document.getElementById('modal-pin-setup').classList.add('hidden');
        showToast('PIN de seguridad activado.', { type: 'success' });
    }

    function removePin() {
        getState().pinCode = '';
        onStateChanged();
        updatePinConfigUI();
        document.getElementById('modal-pin-setup').classList.add('hidden');
        showToast('PIN desactivado.', { type: 'info' });
    }

    // =========================================
    // MODALES Y EVENTOS
    // =========================================
    function populateWalletSelects() {
        const walletOptions = WALLET_NAMES.map(w => `<option value="${escapeHTML(w)}">${escapeHTML(w)}</option>`).join('');
        const allPmOptions = PAYMENT_METHODS.map(w => `<option value="${escapeHTML(w)}">${escapeHTML(w)}</option>`).join('');

        ['transfer-from', 'transfer-to', 'wallet-adjust-select'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = walletOptions;
        });
        const toEl = document.getElementById('transfer-to');
        if (toEl && WALLET_NAMES.length > 1) toEl.value = WALLET_NAMES[1];

        ['debt-pay-method', 'goal-contrib-method'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = allPmOptions;
        });
    }

    function openDebtsModal() {
        const startEl = document.getElementById('debt-start');
        if (startEl && !startEl.value) startEl.value = toDateInputValue(new Date());
        renderDebts();
        document.getElementById('modal-debts').classList.remove('hidden');
    }

    function openGoalsModal() {
        renderGoals();
        document.getElementById('modal-goals').classList.remove('hidden');
    }

    function openWalletsModal() {
        renderWalletsAndCredit();
        document.getElementById('modal-wallets').classList.remove('hidden');
    }

    function openAnnualModal() {
        annualYear = getCurrentDate().getFullYear();
        renderAnnualSummary();
        document.getElementById('modal-annual').classList.remove('hidden');
    }

    function closeWealthModals() {
        ['modal-debts', 'modal-debt-pay', 'modal-goals', 'modal-goal-contrib', 'modal-wallets', 'modal-annual', 'modal-pin-setup'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('hidden');
        });
    }

    function bindWealthEvents() {
        document.getElementById('btn-privacy').addEventListener('click', togglePrivacy);
        document.getElementById('btn-open-debts').addEventListener('click', openDebtsModal);
        document.getElementById('btn-open-goals').addEventListener('click', openGoalsModal);
        document.getElementById('btn-open-wallets').addEventListener('click', openWalletsModal);
        document.getElementById('btn-open-annual').addEventListener('click', openAnnualModal);

        // Recordatorios clicables
        document.getElementById('reminders-banner').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-reminder-target]');
            if (!btn) return;
            if (btn.dataset.reminderTarget === 'debts') openDebtsModal();
            else if (btn.dataset.reminderTarget === 'wallets') openWalletsModal();
            else if (btn.dataset.reminderTarget === 'sublimits' && Finanzas.extras) Finanzas.extras.openSubLimitsModal();
        });

        // Deudas
        document.getElementById('btn-close-debts').addEventListener('click', () => document.getElementById('modal-debts').classList.add('hidden'));
        document.getElementById('tab-debt-owe').addEventListener('click', () => { debtTab = 'owe'; renderDebts(); });
        document.getElementById('tab-debt-owed').addEventListener('click', () => { debtTab = 'owed'; renderDebts(); });
        document.getElementById('btn-strat-snowball').addEventListener('click', () => { debtStrategy = 'snowball'; renderDebts(); });
        document.getElementById('btn-strat-avalanche').addEventListener('click', () => { debtStrategy = 'avalanche'; renderDebts(); });
        document.getElementById('debt-total').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('btn-add-debt').addEventListener('click', addDebt);
        document.getElementById('debts-list-ui').addEventListener('click', async (e) => {
            const payBtn = e.target.closest('button[data-pay-debt]');
            if (payBtn) { openDebtPayModal(Number(payBtn.dataset.payDebt)); return; }
            const delBtn = e.target.closest('button[data-del-debt]');
            if (delBtn) {
                const ok = await showConfirm({ title: 'Eliminar deuda', message: '¿Eliminar este registro de deuda?', confirmText: 'Eliminar', danger: true });
                if (!ok) return;
                const state = getState();
                state.debts = (state.debts || []).filter(d => d.id !== Number(delBtn.dataset.delDebt));
                onStateChanged();
                renderDebts();
            }
        });

        // Abono Deuda
        document.getElementById('btn-close-debt-pay').addEventListener('click', () => document.getElementById('modal-debt-pay').classList.add('hidden'));
        document.getElementById('debt-pay-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('btn-confirm-debt-pay').addEventListener('click', confirmDebtPayment);

        // Metas
        document.getElementById('btn-close-goals').addEventListener('click', () => document.getElementById('modal-goals').classList.add('hidden'));
        document.getElementById('goal-target').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('btn-add-goal').addEventListener('click', addGoal);
        document.getElementById('goals-list-ui').addEventListener('click', async (e) => {
            const contribBtn = e.target.closest('button[data-contrib-goal]');
            if (contribBtn) { openGoalContribModal(Number(contribBtn.dataset.contribGoal)); return; }
            const delBtn = e.target.closest('button[data-del-goal]');
            if (delBtn) {
                const ok = await showConfirm({ title: 'Eliminar meta', message: '¿Eliminar esta meta de ahorro?', confirmText: 'Eliminar', danger: true });
                if (!ok) return;
                const state = getState();
                state.goals = (state.goals || []).filter(g => g.id !== Number(delBtn.dataset.delGoal));
                onStateChanged();
                renderGoals();
            }
        });

        // Aporte Meta
        document.getElementById('btn-close-goal-contrib').addEventListener('click', () => document.getElementById('modal-goal-contrib').classList.add('hidden'));
        document.getElementById('goal-contrib-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('btn-confirm-goal-contrib').addEventListener('click', confirmGoalContribution);

        // Billeteras y Tarjeta
        document.getElementById('btn-close-wallets').addEventListener('click', () => document.getElementById('modal-wallets').classList.add('hidden'));
        document.getElementById('transfer-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('wallet-adjust-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('cc-limit-input').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('btn-exec-transfer').addEventListener('click', executeTransfer);
        document.getElementById('btn-save-wallet-adjust').addEventListener('click', saveWalletAdjustment);
        document.getElementById('btn-save-cc').addEventListener('click', saveCreditCardConfig);

        // Resumen Anual
        document.getElementById('btn-close-annual').addEventListener('click', () => document.getElementById('modal-annual').classList.add('hidden'));
        document.getElementById('btn-annual-prev').addEventListener('click', () => { annualYear--; renderAnnualSummary(); });
        document.getElementById('btn-annual-next').addEventListener('click', () => { annualYear++; renderAnnualSummary(); });

        // PIN
        document.getElementById('btn-manage-pin').addEventListener('click', openPinSetupModal);
        document.getElementById('btn-close-pin-setup').addEventListener('click', () => document.getElementById('modal-pin-setup').classList.add('hidden'));
        document.getElementById('btn-save-pin').addEventListener('click', saveNewPin);
        document.getElementById('btn-remove-pin').addEventListener('click', removePin);
        document.getElementById('pin-keypad').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-pin-key]');
            if (btn) handlePinKey(btn.dataset.pinKey);
        });

        // Cierre por backdrop
        ['modal-debts', 'modal-debt-pay', 'modal-goals', 'modal-goal-contrib', 'modal-wallets', 'modal-annual', 'modal-pin-setup'].forEach(id => {
            const el = document.getElementById(id);
            el.addEventListener('click', (e) => {
                if (e.target === el) el.classList.add('hidden');
            });
        });
    }

    function init(hooks) {
        getState = hooks.getState;
        getCurrentDate = hooks.getCurrentDate;
        onStateChanged = hooks.onStateChanged;
        populateWalletSelects();
        bindWealthEvents();
        applyPrivacyUI();
        updatePinConfigUI();
        renderReminders();
    }

    Finanzas.wealth = {
        init,
        computeWalletBalances,
        renderReminders,
        applyPrivacyUI,
        updatePinConfigUI,
        showPinLockIfEnabled,
        closeWealthModals
    };
})();
