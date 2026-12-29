(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const {
        MONTH_NAMES,
        CATEGORY_ICONS,
        FILTER_LABELS,
        THEME,
        SUBCATEGORIES,
        PAYMENT_METHODS,
        WEEKDAYS_SHORT,
        ANT_EXPENSE_THRESHOLD
    } = Finanzas.CONSTANTS;
    const { formatCOP, getCurrencySymbol, escapeHTML, getIcon, toDateInputValue, getDayGroupLabel } = Finanzas.utils;
    const {
        getPreviousMonthDate,
        hasPreviousMonthBudget,
        getMonthSummary,
        getMonthlyChangeReport,
        getFinancialIdealAnalysis
    } = Finanzas.storage;

    // --- TOASTS ---
    function showToast(message, options = {}) {
        const { type = 'info', actionLabel = '', onAction = null, duration = 3500 } = options;
        const container = document.getElementById('toast-container');
        if (!container) return;

        const styles = {
            info: 'bg-slate-900 dark:bg-slate-800 text-white border-slate-700',
            success: 'bg-emerald-600 text-white border-emerald-500',
            warning: 'bg-amber-500 text-slate-950 border-amber-400',
            error: 'bg-rose-600 text-white border-rose-500'
        };

        const toast = document.createElement('div');
        toast.className = `toast-item pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold ${styles[type] || styles.info}`;
        toast.innerHTML = `
            <span class="leading-snug">${escapeHTML(message)}</span>
            ${actionLabel ? `<button type="button" class="toast-action shrink-0 px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 font-bold uppercase tracking-wide text-[10px] transition-colors">${escapeHTML(actionLabel)}</button>` : ''}
        `;

        const dismiss = () => {
            if (!toast.parentNode) return;
            toast.classList.add('toast-leave');
            setTimeout(() => toast.remove(), 220);
        };

        if (actionLabel && typeof onAction === 'function') {
            toast.querySelector('.toast-action').addEventListener('click', () => {
                onAction();
                dismiss();
            });
        }

        container.appendChild(toast);
        setTimeout(dismiss, duration);
    }

    // --- MODAL CONFIRMACIÓN ---
    function showConfirm({ title = 'Confirmar', message = '', confirmText = 'Confirmar', danger = false }) {
        return new Promise((resolve) => {
            const modal = document.getElementById('modal-confirm');
            const titleEl = document.getElementById('confirm-title');
            const msgEl = document.getElementById('confirm-message');
            const okBtn = document.getElementById('btn-confirm-ok');
            const cancelBtn = document.getElementById('btn-confirm-cancel');

            titleEl.innerText = title;
            msgEl.innerText = message;
            okBtn.innerText = confirmText;
            okBtn.className = danger
                ? 'flex-1 py-2.5 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white transition-colors'
                : 'flex-1 py-2.5 rounded-xl font-bold text-xs bg-indigo-600 hover:bg-indigo-700 text-white transition-colors';

            modal.classList.remove('hidden');

            const cleanup = (result) => {
                modal.classList.add('hidden');
                okBtn.removeEventListener('click', onOk);
                cancelBtn.removeEventListener('click', onCancel);
                modal.removeEventListener('click', onBackdrop);
                document.removeEventListener('keydown', onKey);
                resolve(result);
            };

            const onOk = () => cleanup(true);
            const onCancel = () => cleanup(false);
            const onBackdrop = (e) => { if (e.target === modal) cleanup(false); };
            const onKey = (e) => { if (e.key === 'Escape') cleanup(false); };

            okBtn.addEventListener('click', onOk);
            cancelBtn.addEventListener('click', onCancel);
            modal.addEventListener('click', onBackdrop);
            document.addEventListener('keydown', onKey);
        });
    }

    // --- SELECTS DE SUBCATEGORÍAS Y MÉTODOS DE PAGO ---
    function populateSelectOptions() {
        const subIds = ['trans-subcat', 'edit-trans-subcat', 'quick-subcat'];
        const pmIds = ['trans-payment', 'edit-trans-payment', 'quick-payment'];

        const subOptions = SUBCATEGORIES.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');
        const pmOptions = PAYMENT_METHODS.map(p => `<option value="${escapeHTML(p)}">${escapeHTML(p)}</option>`).join('');

        subIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = subOptions;
        });
        pmIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = pmOptions;
        });
    }

    // --- TEMA Y GOOGLE DRIVE ---
    function updateThemeUI(isDark) {
        document.documentElement.classList.toggle('dark', isDark);
        const btn = document.getElementById('btn-theme');
        if (btn) btn.innerText = isDark ? '☀️' : '🌙';
    }

    function updateDriveUI(driveConfig, isSessionActive) {
        const dot = document.getElementById('drive-dot');
        const label = document.getElementById('drive-label');
        const confSummary = document.getElementById('conf-drive-summary');
        const modalStatus = document.getElementById('drive-account-status');
        const modalLastSync = document.getElementById('drive-last-sync');
        const btnConnect = document.getElementById('btn-drive-connect');
        const actionsBox = document.getElementById('drive-connected-actions');
        const autoSyncToggle = document.getElementById('drive-auto-sync');

        const linked = Boolean(driveConfig.email || isSessionActive);

        if (dot && label) {
            if (!linked) {
                dot.className = 'w-2 h-2 rounded-full bg-gray-400';
                label.innerText = 'Drive';
            } else if (driveConfig.pendingSync) {
                dot.className = 'w-2 h-2 rounded-full bg-amber-500';
                label.innerText = 'Pendiente';
            } else {
                dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
                label.innerText = 'Nube';
            }
        }

        if (confSummary) {
            confSummary.innerText = linked
                ? `Conectado: ${driveConfig.email}${driveConfig.pendingSync ? ' (cambios pendientes)' : ''}`
                : 'Sin cuenta vinculada (solo almacenamiento local)';
        }

        if (modalStatus) {
            modalStatus.innerText = linked
                ? `Cuenta vinculada: ${driveConfig.email}`
                : 'Ninguna cuenta de Google Drive vinculada';
        }

        if (modalLastSync) {
            if (driveConfig.lastSync) {
                const formatted = new Date(driveConfig.lastSync).toLocaleString('es-CO');
                modalLastSync.innerText = `Última sincronización: ${formatted}${driveConfig.pendingSync ? ' · Cambios locales pendientes' : ''}`;
            } else {
                modalLastSync.innerText = linked ? 'Aún sin sincronizar' : 'Conecta cualquier cuenta de Google para guardar tu respaldo en la nube.';
            }
        }

        if (btnConnect) {
            btnConnect.innerText = linked ? '🔄 Cambiar cuenta de Google' : '☁️ Conectar cuenta de Google Drive';
        }

        if (actionsBox) {
            actionsBox.classList.toggle('hidden', !linked);
        }

        if (autoSyncToggle) {
            autoSyncToggle.checked = driveConfig.autoSync !== false;
        }
    }

    function updateTaxLabel(taxRate) {
        const rate = taxRate ?? 4;
        ['tax-label', 'edit-tax-label', 'rec-tax-label'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerText = `${rate}x1000`;
        });
    }

    function renderFilters() {
        const container = document.getElementById('filters-container');
        const cats = ['all', 'needs', 'wants', 'savings', 'extra'];
        container.innerHTML = cats
            .map(c => `
                <button type="button" data-cat="${c}" class="px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border transition-colors bg-white dark:bg-slate-900 text-gray-500 dark:text-slate-400 border-gray-200 dark:border-slate-700">
                    ${FILTER_LABELS[c]}
                </button>
            `)
            .join('');
    }

    function renderConfigRows() {
        const container = document.getElementById('config-rows');
        const items = [
            { k: 'Needs', l: 'Fijos' },
            { k: 'Wants', l: 'Gustos' },
            { k: 'Savings', l: 'Ahorro' }
        ];

        container.innerHTML = items
            .map(i => `
                <div class="space-y-1">
                    <div class="flex justify-between items-end">
                        <span class="text-xs font-bold text-gray-700 dark:text-slate-200">${i.l}</span>
                        <button type="button" data-autofill="p${i.k}" class="text-[10px] text-gray-500 bg-gray-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-gray-200 dark:border-slate-700">⚡ Auto</button>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <div class="relative">
                            <input id="conf-p${i.k}" data-percent-key="${i.k}" type="number" class="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded px-2 py-2 text-right text-sm outline-none dark:text-white" placeholder="0">
                            <span class="absolute right-7 top-2 text-xs text-gray-400 pointer-events-none">%</span>
                        </div>
                        <div class="relative">
                            <span class="absolute left-2 top-2 text-xs text-gray-400 pointer-events-none">$</span>
                            <input id="conf-m${i.k}" data-money-key="${i.k}" type="text" inputmode="numeric" class="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded px-2 py-2 pl-5 text-right text-sm outline-none dark:text-white font-mono" placeholder="0">
                        </div>
                    </div>
                </div>
            `)
            .join('');
    }

    function renderComparison(state, currentDate, currentSpent) {
        const el = document.getElementById('month-comparison');
        if (!el) return;

        const prevDate = getPreviousMonthDate(currentDate);
        const prevSummary = getMonthSummary(state, prevDate);
        const prevMonthName = MONTH_NAMES[prevDate.getMonth()];

        if (prevSummary.totalSpent <= 0 && currentSpent <= 0) {
            el.classList.add('hidden');
            return;
        }

        el.classList.remove('hidden');

        if (prevSummary.totalSpent <= 0) {
            el.innerHTML = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-semibold">📊 Primer mes con gastos vs ${prevMonthName}</span>`;
            return;
        }

        const diff = currentSpent - prevSummary.totalSpent;
        const pct = Math.abs((diff / prevSummary.totalSpent) * 100).toFixed(0);

        if (diff === 0) {
            el.innerHTML = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-semibold">⚖️ Mismo gasto que ${prevMonthName}</span>`;
        } else if (diff < 0) {
            el.innerHTML = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400/20 text-emerald-100 text-[11px] font-semibold">📉 ${pct}% menos gasto que ${prevMonthName}</span>`;
        } else {
            el.innerHTML = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-400/25 text-rose-100 text-[11px] font-semibold">📈 ${pct}% más gasto que ${prevMonthName}</span>`;
        }
    }

    function renderCards(budget, spent) {
        const cardsCont = document.getElementById('cards-container');
        const limits = { needs: budget.mNeeds, wants: budget.mWants, savings: budget.mSavings };

        cardsCont.innerHTML = ['needs', 'wants', 'savings']
            .map(k => {
                const limit = limits[k] || 0;
                const s = spent[k];
                const pct = limit > 0 ? Math.min((s / limit) * 100, 100) : (s > 0 ? 100 : 0);
                const rem = limit - s;
                const isOver = rem < 0;
                const t = THEME[k];
                const pKey = 'p' + k.charAt(0).toUpperCase() + k.slice(1);
                const pctStored = budget[pKey] || 0;

                return `
                    <div class="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm fade-in">
                        <div class="flex justify-between items-center mb-2">
                            <div class="flex items-center gap-2">
                                <span class="text-lg">${CATEGORY_ICONS[k]}</span>
                                <div>
                                    <h3 class="font-bold text-xs uppercase ${t.text}">${t.label}</h3>
                                    <span class="text-[10px] text-gray-400">${budget.autoMode ? 'Auto' : 'Manual'}: ${pctStored}%</span>
                                </div>
                            </div>
                            <div class="text-right">
                                <p class="text-[9px] uppercase text-gray-400 font-bold">Tope</p>
                                <p class="text-xs font-mono font-bold dark:text-white">$ ${formatCOP(limit)}</p>
                            </div>
                        </div>
                        <div class="h-1.5 w-full bg-gray-200 dark:bg-slate-800 rounded-full overflow-hidden mb-1.5">
                            <div class="h-full transition-all duration-500 ${isOver ? 'bg-red-500' : t.color}" style="width: ${isOver ? 100 : pct}%"></div>
                        </div>
                        <div class="flex justify-between text-xs items-center">
                            <span class="font-mono font-bold ${t.text}">$ ${formatCOP(s)}</span>
                            <span class="font-mono font-bold ${isOver ? 'text-red-500' : 'text-gray-500 dark:text-slate-400'}">
                                ${isOver ? 'Exceso: ' : 'Disp: '}$ ${formatCOP(Math.abs(rem))}
                            </span>
                        </div>
                    </div>
                `;
            })
            .join('');
    }

    function renderChart(spent, totalSpent) {
        const totalPie = totalSpent || 1;
        const pN = (spent.needs / totalPie) * 100;
        const pW = (spent.wants / totalPie) * 100;
        const pS = (spent.savings / totalPie) * 100;

        const grad = totalSpent > 0
            ? `conic-gradient(#3b82f6 0% ${pN}%, #ec4899 ${pN}% ${pN + pW}%, #10b981 ${pN + pW}% 100%)`
            : '#e2e8f0';

        document.getElementById('pie-chart').style.background = grad;
        document.getElementById('chart-legend').innerHTML = `
            <div class="flex items-center gap-1.5"><div class="w-2.5 h-2.5 rounded-full bg-blue-500"></div>Fijos ${pN.toFixed(0)}%</div>
            <div class="flex items-center gap-1.5"><div class="w-2.5 h-2.5 rounded-full bg-pink-500"></div>Gustos ${pW.toFixed(0)}%</div>
            <div class="flex items-center gap-1.5"><div class="w-2.5 h-2.5 rounded-full bg-emerald-500"></div>Ahorro ${pS.toFixed(0)}%</div>
        `;
    }

    function renderWeeklyAndInsights(summary) {
        const chartEl = document.getElementById('weekly-chart');
        const insightsEl = document.getElementById('insights-panel');

        if (chartEl) {
            const maxVal = Math.max(...summary.byWeekday, 1);
            chartEl.innerHTML = summary.byWeekday
                .map((val, idx) => {
                    const heightPct = val > 0 ? Math.max(10, Math.round((val / maxVal) * 100)) : 4;
                    return `
                        <div class="flex flex-col items-center gap-1 flex-1" title="${WEEKDAYS_SHORT[idx]}: $ ${formatCOP(val)}">
                            <span class="text-[9px] font-mono text-gray-400 truncate max-w-full">${val > 0 ? (val >= 1000 ? `${Math.round(val / 1000)}k` : val) : ''}</span>
                            <div class="w-full h-20 flex items-end justify-center bg-gray-100 dark:bg-slate-800/70 rounded-md overflow-hidden p-0.5">
                                <div class="w-full rounded-sm transition-all duration-500 ${val > 0 ? 'bg-indigo-500 dark:bg-indigo-400' : 'bg-gray-300 dark:bg-slate-700'}" style="height: ${heightPct}%"></div>
                            </div>
                            <span class="text-[10px] font-bold text-gray-500 dark:text-slate-400">${WEEKDAYS_SHORT[idx]}</span>
                        </div>
                    `;
                })
                .join('');
        }

        if (insightsEl) {
            const topHtml = summary.topConcepts.length
                ? summary.topConcepts
                      .map((item, idx) => `
                          <div class="flex justify-between items-center text-xs py-1 border-b border-gray-100 dark:border-slate-800 last:border-none">
                              <span class="text-gray-700 dark:text-slate-200 truncate pr-2"><strong>${idx + 1}.</strong> ${escapeHTML(item.name)}</span>
                              <span class="font-mono font-bold text-gray-800 dark:text-white shrink-0">$ ${formatCOP(item.amount)}</span>
                          </div>
                      `)
                      .join('')
                : '<p class="text-[11px] text-gray-400">Sin gastos suficientes este mes.</p>';

            insightsEl.innerHTML = `
                <div class="space-y-3">
                    <div>
                        <p class="text-[10px] font-bold uppercase text-gray-400 mb-1">🔥 Top 3 conceptos del mes</p>
                        ${topHtml}
                    </div>
                    <div class="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl p-2.5 flex justify-between items-center">
                        <div>
                            <p class="text-[11px] font-bold text-amber-800 dark:text-amber-300">🐜 Gastos hormiga (≤ $${formatCOP(ANT_EXPENSE_THRESHOLD)})</p>
                            <p class="text-[10px] text-amber-700/80 dark:text-amber-400/80">${summary.antCount} movimiento(s) pequeño(s)</p>
                        </div>
                        <span class="font-mono text-xs font-bold text-amber-900 dark:text-amber-200">$ ${formatCOP(summary.antTotal)}</span>
                    </div>
                </div>
            `;
        }
    }

    function renderQuickExpenses(quickList) {
        const bar = document.getElementById('quick-expenses-bar');
        const listEl = document.getElementById('quick-list-ui');
        const list = quickList || [];

        if (bar) {
            const chips = list
                .map(q => {
                    const isInc = q.category === 'extra';
                    const chipStyle = isInc
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-200'
                        : 'bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border-indigo-200 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-200';
                    return `
                        <button type="button" data-quick-run="${q.id}" class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition-colors active:scale-95 ${chipStyle}">
                            <span>${getIcon(q.name, q.category)}</span>
                            <span>${escapeHTML(q.name)}</span>
                            <span class="font-mono text-[10px] opacity-80">${isInc ? '+' : ''}$${formatCOP(q.amount)}</span>
                        </button>
                    `;
                })
                .join('');

            bar.innerHTML = `
                ${chips}
                <button type="button" id="btn-open-quick-inline" class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-500 dark:text-slate-300 text-xs font-bold border border-gray-200 dark:border-slate-700 transition-colors" title="Configurar gastos rápidos">
                    ⚡ Editar
                </button>
            `;
        }

        if (listEl) {
            if (list.length === 0) {
                listEl.innerHTML = '<p class="text-center text-xs text-gray-400 py-4">Sin botones rápidos.</p>';
            } else {
                listEl.innerHTML = list
                    .map(q => `
                        <div class="flex justify-between items-center gap-2 bg-gray-50 dark:bg-slate-800 px-3 py-2 rounded-xl border border-gray-100 dark:border-slate-700">
                            <div class="min-w-0 flex-1">
                                <p class="text-xs font-bold dark:text-white truncate">${getIcon(q.name, q.category)} ${escapeHTML(q.name)}</p>
                                <p class="text-[10px] text-gray-400 truncate">${FILTER_LABELS[q.category] || q.category} · ${escapeHTML(q.subcategory || 'Otros')} · ${escapeHTML(q.paymentMethod || 'Efectivo')}</p>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <input type="text" inputmode="numeric" data-quick-price="${q.id}" value="${formatCOP(q.amount)}" aria-label="Precio de ${escapeHTML(q.name)}" class="w-24 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-600 rounded-lg px-2 py-1 text-right text-xs font-mono font-bold outline-none dark:text-white">
                                <button type="button" data-edit-quick="${q.id}" class="p-1 text-gray-400 hover:text-indigo-500 text-xs" title="Editar botón">✏️</button>
                                <button type="button" data-remove-quick="${q.id}" class="p-1 text-gray-400 hover:text-rose-500 text-xs" title="Eliminar">✕</button>
                            </div>
                        </div>
                    `)
                    .join('');
            }
        }
    }

    function renderHistory(list, currentFilter, searchQuery, taxRate) {
        const cont = document.getElementById('history-list');
        const subtotalEl = document.getElementById('history-total-display');
        const query = (searchQuery || '').trim().toLowerCase();

        let filtered = currentFilter === 'all' ? list : list.filter(t => t.category === currentFilter);
        if (query) {
            filtered = filtered.filter(t =>
                (t.name || '').toLowerCase().includes(query) ||
                (t.note || '').toLowerCase().includes(query) ||
                (t.subcategory || '').toLowerCase().includes(query) ||
                (t.paymentMethod || '').toLowerCase().includes(query)
            );
        }

        let subtotalText = '';
        if (['needs', 'wants', 'savings'].includes(currentFilter)) {
            const sum = filtered.reduce((acc, t) => acc + t.amount, 0);
            subtotalText = `Total: $ ${formatCOP(sum)}`;
        } else if (currentFilter === 'extra') {
            const sum = filtered.reduce((acc, t) => acc + t.amount, 0);
            subtotalText = `Total: +$ ${formatCOP(sum)}`;
        } else {
            const net = filtered.reduce((acc, t) => acc + (t.category === 'extra' ? t.amount : -t.amount), 0);
            subtotalText = `Neto: ${net >= 0 ? '' : '-'}$ ${formatCOP(Math.abs(net))}`;
        }
        subtotalEl.innerText = subtotalText;

        if (filtered.length === 0) {
            cont.innerHTML = `<div class="p-8 text-center text-gray-400 text-xs">${query ? 'Sin coincidencias para la búsqueda.' : 'Sin registros en este mes.'}</div>`;
            return;
        }

        // Agrupar por día (YYYY-MM-DD)
        const groups = new Map();
        filtered.forEach(t => {
            const dayKey = toDateInputValue(new Date(t.date));
            if (!groups.has(dayKey)) groups.set(dayKey, []);
            groups.get(dayKey).push(t);
        });

        const defaultRate = taxRate ?? 4;
        let html = '';

        groups.forEach((items, dayKey) => {
            const dayNet = items.reduce((acc, t) => acc + (t.category === 'extra' ? t.amount : -t.amount), 0);
            const dayLabel = getDayGroupLabel(dayKey);

            html += `
                <div class="sticky top-0 z-10 flex justify-between items-center px-3.5 py-1.5 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur border-y border-gray-100 dark:border-slate-800 text-[11px] font-bold">
                    <span class="text-gray-600 dark:text-slate-300">${dayLabel} (${items.length})</span>
                    <span class="font-mono ${dayNet >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-slate-400'}">
                        ${dayNet >= 0 ? '+' : '-'}$ ${formatCOP(Math.abs(dayNet))}
                    </span>
                </div>
            `;

            html += items
                .map(t => {
                    const appliedRate = t.taxRate ?? defaultRate;
                    return `
                        <div class="flex justify-between items-start gap-2 p-3.5 border-b border-gray-100 dark:border-slate-800/80 hover:bg-gray-50/70 dark:hover:bg-slate-800/40 transition-colors fade-in">
                            <div class="flex items-start gap-3 min-w-0">
                                <div class="text-lg shrink-0 mt-0.5">${getIcon(t.name, t.category)}</div>
                                <div class="min-w-0">
                                    <p class="text-xs sm:text-sm font-bold text-gray-800 dark:text-white truncate">${escapeHTML(t.name)}</p>
                                    <div class="flex flex-wrap items-center gap-1 mt-0.5 text-[10px] text-gray-400">
                                        <span class="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 font-medium">${escapeHTML(t.subcategory || FILTER_LABELS[t.category] || 'Otros')}</span>
                                        <span class="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 font-medium">${escapeHTML(t.paymentMethod || 'Efectivo')}</span>
                                        ${t.tax ? `<span class="text-indigo-500 font-bold">(+${appliedRate}x1000)</span>` : ''}
                                    </div>
                                    ${t.note ? `<p class="text-[11px] text-gray-500 dark:text-slate-400 mt-1 italic break-words">“${escapeHTML(t.note)}”</p>` : ''}
                                </div>
                            </div>
                            <div class="flex flex-col items-end gap-1 shrink-0">
                                <span class="font-mono text-xs sm:text-sm font-bold ${t.category === 'extra' ? 'text-purple-500' : 'text-gray-700 dark:text-slate-200'}">
                                    ${t.category === 'extra' ? '+' : '-'} ${formatCOP(t.amount)}
                                </span>
                                <div class="flex items-center gap-1">
                                    ${t.receipt ? `<button type="button" data-view-receipt="${t.id}" class="p-1 rounded-lg text-indigo-500 hover:bg-indigo-50 dark:hover:bg-slate-800 text-xs" title="Ver recibo">🧾</button>` : ''}
                                    <button type="button" data-edit-trans="${t.id}" class="p-1 rounded-lg text-gray-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-slate-800 text-xs transition-colors" aria-label="Editar movimiento" title="Editar">✏️</button>
                                    <button type="button" data-delete-trans="${t.id}" class="p-1 rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-slate-800 text-xs transition-colors" aria-label="Eliminar movimiento" title="Eliminar">🗑️</button>
                                </div>
                            </div>
                        </div>
                    `;
                })
                .join('');
        });

        cont.innerHTML = html;
    }

    function renderConcepts(concepts) {
        const dl = document.getElementById('concepts-datalist');
        dl.innerHTML = concepts.map(c => `<option value="${escapeHTML(c)}">`).join('');

        const clList = document.getElementById('concepts-list-ui');
        if (concepts.length === 0) {
            clList.innerHTML = '<p class="text-center text-xs text-gray-400 py-4">Sin conceptos guardados.</p>';
            return;
        }
        clList.innerHTML = concepts
            .map((c, i) => `
                <div class="flex justify-between items-center bg-gray-50 dark:bg-slate-800 px-3 py-2 rounded-lg border border-gray-100 dark:border-slate-700">
                    <span class="text-sm dark:text-white">${escapeHTML(c)}</span>
                    <button type="button" data-remove-concept="${i}" class="text-gray-400 hover:text-red-500 px-1" aria-label="Eliminar concepto">✕</button>
                </div>
            `)
            .join('');
    }

    function renderRecurring(recurring, taxRate) {
        const listEl = document.getElementById('recurring-list-ui');
        const applyBtn = document.getElementById('btn-apply-recurring');
        if (!listEl) return;

        if (!recurring || recurring.length === 0) {
            listEl.innerHTML = '<p class="text-center text-xs text-gray-400 py-4">No tienes gastos recurrentes configurados.</p>';
            if (applyBtn) applyBtn.disabled = true;
            return;
        }

        if (applyBtn) applyBtn.disabled = false;
        const rate = taxRate ?? 4;

        listEl.innerHTML = recurring
            .map(r => `
                <div class="flex justify-between items-center bg-gray-50 dark:bg-slate-800 px-3 py-2.5 rounded-xl border border-gray-100 dark:border-slate-700">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="text-base">${getIcon(r.name, r.category)}</span>
                        <div class="min-w-0">
                            <p class="text-xs font-bold text-gray-800 dark:text-white truncate">${escapeHTML(r.name)}</p>
                            <p class="text-[10px] text-gray-400">
                                ${FILTER_LABELS[r.category] || r.category} · $ ${formatCOP(r.amount)}
                                ${r.hasTax ? ` (+${rate}x1000)` : ''}
                            </p>
                        </div>
                    </div>
                    <button type="button" data-remove-recurring="${r.id}" class="text-gray-400 hover:text-rose-500 p-1" aria-label="Eliminar recurrente">✕</button>
                </div>
            `)
            .join('');
    }

    // --- INFORME MENSUAL DE CAMBIOS ---
    function renderMonthlyReport(state, currentDate) {
        const container = document.getElementById('report-content');
        if (!container) return;

        const report = getMonthlyChangeReport(state, currentDate);
        const currMonth = `${MONTH_NAMES[currentDate.getMonth()]} ${currentDate.getFullYear()}`;
        const prevMonth = `${MONTH_NAMES[report.prevDate.getMonth()]} ${report.prevDate.getFullYear()}`;

        const diffBadge =
            report.diffSpentPct === null
                ? `<span class="text-xs text-gray-400">Sin datos en ${prevMonth} para comparar.</span>`
                : `<span class="inline-block px-2.5 py-1 rounded-full text-xs font-bold ${report.diffSpent <= 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'}">
                    ${report.diffSpent <= 0 ? '📉 Bajaste' : '📈 Subiste'} $ ${formatCOP(Math.abs(report.diffSpent))} (${Math.abs(report.diffSpentPct).toFixed(1)}%) vs ${prevMonth}
                  </span>`;

        const catRows = report.categories
            .map(c => {
                const t = THEME[c.cat];
                const arrow = c.diffAmt === 0 ? '→' : c.diffAmt > 0 ? '▲' : '▼';
                const colorClass =
                    c.cat === 'savings'
                        ? (c.diffAmt >= 0 ? 'text-emerald-500' : 'text-rose-500')
                        : (c.diffAmt <= 0 ? 'text-emerald-500' : 'text-rose-500');
                return `
                    <div class="bg-gray-50 dark:bg-slate-800/60 rounded-xl p-3 border border-gray-100 dark:border-slate-700/70 flex justify-between items-center">
                        <div>
                            <p class="text-xs font-bold ${t.text}">${CATEGORY_ICONS[c.cat]} ${t.label}</p>
                            <p class="text-[11px] text-gray-400">Uso real: ${c.prevPct.toFixed(0)}% → <strong>${c.currPct.toFixed(0)}%</strong></p>
                        </div>
                        <div class="text-right">
                            <p class="font-mono text-xs font-bold dark:text-white">$ ${formatCOP(c.currAmt)}</p>
                            <p class="font-mono text-[10px] font-bold ${colorClass}">${arrow} $ ${formatCOP(Math.abs(c.diffAmt))}</p>
                        </div>
                    </div>
                `;
            })
            .join('');

        const subRows = report.subChanges.length
            ? report.subChanges
                  .map(s => `
                      <div class="flex justify-between items-center text-xs py-1.5 border-b border-gray-100 dark:border-slate-800 last:border-none">
                          <span class="text-gray-700 dark:text-slate-200 font-medium">${escapeHTML(s.sub)}</span>
                          <span class="font-mono font-bold ${s.diff <= 0 ? 'text-emerald-500' : 'text-rose-500'}">
                              ${s.diff >= 0 ? '+' : '-'}$ ${formatCOP(Math.abs(s.diff))}
                          </span>
                      </div>
                  `)
                  .join('')
            : '<p class="text-xs text-gray-400">Aún no hay suficientes cambios por subcategoría.</p>';

        const pmRows = Object.entries(report.curr.byPaymentMethod)
            .sort((a, b) => b[1] - a[1])
            .map(([pm, amt]) => `
                <div class="flex justify-between items-center text-xs py-1">
                    <span class="text-gray-600 dark:text-slate-300">${escapeHTML(pm)}</span>
                    <span class="font-mono font-bold dark:text-white">$ ${formatCOP(amt)}</span>
                </div>
            `)
            .join('') || '<p class="text-xs text-gray-400">Sin movimientos registrados.</p>';

        container.innerHTML = `
            <div class="space-y-4">
                <div class="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/50 rounded-xl p-3.5 space-y-1.5">
                    <p class="text-[11px] font-bold uppercase text-indigo-600 dark:text-indigo-300">${currMonth} vs ${prevMonth}</p>
                    <p class="text-sm font-bold text-gray-800 dark:text-white">Gasto total: $ ${formatCOP(report.curr.totalSpent)}</p>
                    <div>${diffBadge}</div>
                    <p class="text-[11px] text-gray-500 dark:text-slate-400 pt-1">
                        Tu distribución automática se adaptó a <strong>${report.curr.budget.pNeeds}% Fijos / ${report.curr.budget.pWants}% Gustos / ${report.curr.budget.pSavings}% Ahorro</strong> según tu hábito real.
                    </p>
                </div>

                <div class="space-y-2">
                    <h4 class="text-xs font-bold uppercase text-gray-500">Cambios por categoría</h4>
                    ${catRows}
                </div>

                <div class="space-y-1.5">
                    <h4 class="text-xs font-bold uppercase text-gray-500">Mayores variaciones por subcategoría</h4>
                    <div class="bg-gray-50 dark:bg-slate-800/50 rounded-xl p-3 border border-gray-100 dark:border-slate-700/70">
                        ${subRows}
                    </div>
                </div>

                <div class="space-y-1.5">
                    <h4 class="text-xs font-bold uppercase text-gray-500">Gasto por método de pago</h4>
                    <div class="bg-gray-50 dark:bg-slate-800/50 rounded-xl p-3 border border-gray-100 dark:border-slate-700/70">
                        ${pmRows}
                    </div>
                </div>
            </div>
        `;
    }

    // --- MENÚ DE AYUDA: IDEAL FINANCIERO ---
    function renderFinancialIdeal(state, currentDate) {
        const el = document.getElementById('help-ideal-content');
        if (!el) return;

        const analysis = getFinancialIdealAnalysis(state, currentDate);

        if (!analysis.hasData) {
            el.innerHTML = `
                <div class="text-center py-6 space-y-2">
                    <p class="text-2xl">🎯</p>
                    <p class="text-sm font-bold dark:text-white">Registra tu ingreso y primeros movimientos</p>
                    <p class="text-xs text-gray-400">Así calcularemos tu salud financiera y exactamente cuánto te falta para alcanzar el ideal (≤ 50% Fijos, ≤ 30% Gustos, ≥ 20% Ahorro).</p>
                </div>
            `;
            return;
        }

        const scoreColor =
            analysis.score >= 80 ? 'text-emerald-500' : analysis.score >= 55 ? 'text-amber-500' : 'text-rose-500';

        const cards = analysis.items
            .map(item => `
                <div class="bg-gray-50 dark:bg-slate-800/60 rounded-xl p-3.5 border ${item.isGood ? 'border-emerald-200 dark:border-emerald-800/60' : 'border-amber-200 dark:border-amber-800/60'} space-y-1.5">
                    <div class="flex justify-between items-center">
                        <span class="text-xs font-bold dark:text-white">${CATEGORY_ICONS[item.key]} ${item.label}</span>
                        <span class="text-[11px] font-mono font-bold ${item.isGood ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}">
                            Actual: ${item.realPct.toFixed(1)}% · Ideal: ${item.key === 'savings' ? '≥' : '≤'} ${item.idealPct}%
                        </span>
                    </div>
                    <p class="text-[11px] text-gray-600 dark:text-slate-300">
                        ${item.isGood
                            ? item.advice
                            : `${item.advice} <strong>$ ${formatCOP(item.gapMoney)}</strong> (${item.gapPct.toFixed(1)}%) para alcanzar el ideal financiero.`}
                    </p>
                </div>
            `)
            .join('');

        el.innerHTML = `
            <div class="space-y-4">
                <div class="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl p-4 text-white flex items-center justify-between">
                    <div>
                        <p class="text-[10px] uppercase tracking-wider opacity-80 font-bold">Puntaje de Salud Financiera</p>
                        <p class="text-xs opacity-90 mt-0.5">Meta ideal: ≤ 50% Fijos · ≤ 30% Gustos · ≥ 20% Ahorro</p>
                    </div>
                    <div class="bg-white dark:bg-slate-900 rounded-xl px-3.5 py-2 text-center shadow">
                        <span class="text-2xl font-mono font-extrabold ${scoreColor}">${analysis.score}</span>
                        <span class="block text-[9px] font-bold text-gray-400">/ 100</span>
                    </div>
                </div>
                <div class="space-y-2.5">${cards}</div>
            </div>
        `;
    }

    function updateFilterButtons(currentFilter) {
        document.querySelectorAll('#filters-container button').forEach(btn => {
            const isActive = btn.dataset.cat === currentFilter;
            btn.classList.toggle('bg-indigo-600', isActive);
            btn.classList.toggle('text-white', isActive);
            btn.classList.toggle('border-indigo-600', isActive);
            btn.classList.toggle('bg-white', !isActive);
            btn.classList.toggle('dark:bg-slate-900', !isActive);
            btn.classList.toggle('text-gray-500', !isActive);
            btn.classList.toggle('dark:text-slate-400', !isActive);
        });
    }

    function renderAll(state, currentDate, currentFilter, searchQuery) {
        document.getElementById('current-month-display').innerText =
            `${MONTH_NAMES[currentDate.getMonth()]} ${currentDate.getFullYear()}`;

        const summary = getMonthSummary(state, currentDate);
        const { budget, isVariableIncome, transactions, spent, totalSpent, totalExtra, totalTax, balance } = summary;
        const taxRate = state.taxRate ?? 4;
        const sym = getCurrencySymbol();

        document.getElementById('balance-main').innerText = `${balance < 0 ? '-' : ''}${sym} ${formatCOP(Math.abs(balance))}`;
        document.getElementById('income-base').innerText = isVariableIncome
            ? `${summary.incomeCount} entrada(s)`
            : `${sym} ${formatCOP(budget.income)}`;
        const baseLabel = document.getElementById('income-base-label');
        if (baseLabel) baseLabel.innerText = isVariableIncome ? 'Variable' : 'Base fija';
        const extraLabel = document.getElementById('income-extra-label');
        if (extraLabel) extraLabel.innerText = isVariableIncome ? 'Ingresos' : 'Extra';

        document.getElementById('income-extra').innerText = `+ ${sym} ${formatCOP(totalExtra)}`;
        document.getElementById('total-spent').innerText = `- ${sym} ${formatCOP(totalSpent)}`;
        document.getElementById('tax-total-display').innerText =
            totalTax > 0 ? `Impuestos (${taxRate}x1000): ${sym} ${formatCOP(totalTax)}` : '';

        // Balance Neto Real (Disponible + Me deben - Debo)
        const debts = state.debts || [];
        const totalOwe = debts.filter(d => d.type === 'owe').reduce((a, d) => a + Math.max(0, d.total - d.paid), 0);
        const totalOwed = debts.filter(d => d.type === 'owed').reduce((a, d) => a + Math.max(0, d.total - d.paid), 0);
        const netWorth = balance + totalOwed - totalOwe;

        const nwMain = document.getElementById('net-worth-main');
        const nwCash = document.getElementById('nw-cash');
        const nwOwed = document.getElementById('nw-owed');
        const nwOwe = document.getElementById('nw-owe');
        if (nwMain && nwCash && nwOwed && nwOwe) {
            nwMain.innerText = `${netWorth < 0 ? '-' : ''}${sym} ${formatCOP(Math.abs(netWorth))}`;
            nwMain.className = `font-mono text-lg font-extrabold ${netWorth < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`;
            nwCash.innerText = `${balance < 0 ? '-' : ''}${sym} ${formatCOP(Math.abs(balance))}`;
            nwOwed.innerText = `+ ${sym} ${formatCOP(totalOwed)}`;
            nwOwe.innerText = `- ${sym} ${formatCOP(totalOwe)}`;
        }

        // Presupuesto diario disponible ("Hoy puedes gastar")
        const dailyAllowanceEl = document.getElementById('daily-allowance-val');
        const dailyMetaEl = document.getElementById('daily-allowance-meta');
        if (dailyAllowanceEl && dailyMetaEl) {
            dailyAllowanceEl.innerText = `${sym} ${formatCOP(summary.dailyAllowance)}`;
            const todayIncomeText = summary.todayIncome > 0 ? ` · Hoy entró: +${sym}${formatCOP(summary.todayIncome)}` : '';
            dailyMetaEl.innerText = summary.isCurrentMonth
                ? `Hoy gastado: ${sym}${formatCOP(summary.todaySpent)}${todayIncomeText} · ${summary.remainingDays}d rest.`
                : `Promedio diario del mes (${summary.daysInMonth} días)`;
        }

        // Proyección predictiva de fin de mes
        const projEl = document.getElementById('month-projection');
        if (projEl) {
            if (summary.isCurrentMonth && summary.totalSpent > 0 && summary.totalIncome > 0) {
                projEl.classList.remove('hidden');
                if (summary.projectedEndBalance < 0) {
                    const dayWarn = summary.runOutDay ? ` (te quedarías sin saldo el día ${summary.runOutDay})` : '';
                    projEl.className = 'mt-2.5 text-[10px] font-semibold px-3 py-1.5 rounded-lg bg-rose-500/25 text-rose-100 text-center';
                    projEl.innerText = `🔮 Ritmo actual (${sym}${formatCOP(summary.avgDailySpend)}/día): déficit estimado -${sym}${formatCOP(Math.abs(summary.projectedEndBalance))}${dayWarn}`;
                } else {
                    projEl.className = 'mt-2.5 text-[10px] font-semibold px-3 py-1.5 rounded-lg bg-emerald-400/20 text-emerald-100 text-center';
                    projEl.innerText = `🔮 Proyección fin de mes: +${sym}${formatCOP(summary.projectedEndBalance)} (ritmo: ${sym}${formatCOP(summary.avgDailySpend)}/día)`;
                }
            } else {
                projEl.classList.add('hidden');
            }
        }

        const copyBanner = document.getElementById('copy-budget-banner');
        if (copyBanner) {
            const showBanner = !isVariableIncome && budget.income === 0 && hasPreviousMonthBudget(state, currentDate);
            copyBanner.classList.toggle('hidden', !showBanner);
        }

        renderComparison(state, currentDate, totalSpent);
        renderCards(budget, spent);
        renderChart(spent, totalSpent);
        renderWeeklyAndInsights(summary);
        renderQuickExpenses(state.quickExpenses);
        renderHistory(transactions, currentFilter, searchQuery, taxRate);
        renderConcepts(state.concepts);
        renderRecurring(state.recurring || [], taxRate);
        updateFilterButtons(currentFilter);
        updateTaxLabel(taxRate);
    }

    Finanzas.ui = {
        showToast,
        showConfirm,
        populateSelectOptions,
        updateThemeUI,
        updateDriveUI,
        updateTaxLabel,
        renderFilters,
        renderConfigRows,
        renderMonthlyReport,
        renderFinancialIdeal,
        renderAll
    };
})();
