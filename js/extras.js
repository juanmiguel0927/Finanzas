(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { MONTH_NAMES, WEEKDAYS_SHORT, SUBCATEGORIES } = Finanzas.CONSTANTS;
    const { formatCOP, parseClean, formatInput, escapeHTML, toDateInputValue, getIcon } = Finanzas.utils;
    const { getMonthSummary } = Finanzas.storage;
    const { showToast } = Finanzas.ui;

    let getState = () => null;
    let getCurrentDate = () => new Date();
    let onStateChanged = () => {};
    let selectedCalendarDay = null;
    let activeRecognition = null;

    // =========================================
    // 1. REGISTRO POR VOZ (WEB SPEECH API)
    // =========================================
    function parseVoiceTranscript(raw) {
        const text = (raw || '').toLowerCase().trim();
        let amount = 0;

        // Detectar montos: "un millón", "1.5 millones", "20 mil", "15000", "50k"
        const millionMatch = text.match(/(\d+(?:[.,]\d+)?)\s*millon(?:es)?|un\s+mill[oó]n/);
        const thousandMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:mil|k)\b/);
        const plainNumMatch = text.match(/\b(\d{3,9}(?:[.,]\d{3})*)\b/);

        if (millionMatch) {
            const base = millionMatch[1] ? parseFloat(millionMatch[1].replace(',', '.')) : 1;
            amount = Math.round(base * 1000000);
        } else if (thousandMatch) {
            const base = parseFloat(thousandMatch[1].replace(',', '.'));
            amount = Math.round(base * 1000);
        } else if (plainNumMatch) {
            amount = parseClean(plainNumMatch[1]);
        }

        // Detectar método de pago
        let paymentMethod = 'Efectivo';
        if (text.includes('nequi') || text.includes('daviplata')) paymentMethod = 'Nequi / Daviplata';
        else if (text.includes('crédito') || text.includes('credito') || text.includes('tarjeta')) paymentMethod = 'Tarjeta Crédito';
        else if (text.includes('débito') || text.includes('debito')) paymentMethod = 'Débito';
        else if (text.includes('transferencia')) paymentMethod = 'Transferencia';

        // Detectar categoría y subcategoría
        let category = 'wants';
        let subcategory = 'Otros';

        if (/\b(ingreso|pago|venta|sueldo|n[oó]mina|cobro|recib[ií]|gan[eé])\b/.test(text)) {
            category = 'extra';
            subcategory = 'Ingreso / Ventas';
        } else if (/\b(ahorro|ahorr[eé]|inversi[oó]n)\b/.test(text)) {
            category = 'savings';
            subcategory = 'Ahorro / Inversión';
        } else if (/\b(arriendo|luz|agua|gas|internet|celular|mercado|almuerzo|desayuno|cena|comida|pasaje|bus|transporte|uber|gasolina|salud|farmacia|m[eé]dico|deuda)\b/.test(text)) {
            category = 'needs';
            if (/\b(mercado|almuerzo|desayuno|cena|comida)\b/.test(text)) subcategory = 'Alimentación';
            else if (/\b(pasaje|bus|transporte|uber|gasolina)\b/.test(text)) subcategory = 'Transporte';
            else if (/\b(arriendo)\b/.test(text)) subcategory = 'Vivienda';
            else if (/\b(luz|agua|gas|internet|celular)\b/.test(text)) subcategory = 'Servicios';
            else if (/\b(salud|farmacia|m[eé]dico)\b/.test(text)) subcategory = 'Salud';
            else if (/\b(deuda)\b/.test(text)) subcategory = 'Deudas';
        } else if (/\b(caf[eé]|tinto|antojo|helado|dulce|cerveza)\b/.test(text)) {
            category = 'wants';
            subcategory = 'Café / Antojos';
        } else if (/\b(cine|netflix|spotify|fiesta|salida)\b/.test(text)) {
            category = 'wants';
            subcategory = 'Entretenimiento';
        } else if (/\b(ropa|zapatos|compra)\b/.test(text)) {
            category = 'wants';
            subcategory = 'Compras';
        }

        // Limpiar el nombre del concepto
        let cleanName = raw
            .replace(/(\d+(?:[.,]\d+)?)\s*millon(?:es)?|un\s+mill[oó]n/gi, '')
            .replace(/(\d+(?:[.,]\d+)?)\s*(?:mil|k)\b/gi, '')
            .replace(/\b\d{3,9}(?:[.,]\d{3})*\b/g, '')
            .replace(/\b(pesos|cop|en|con|por|de|nequi|daviplata|efectivo|tarjeta|cr[eé]dito|d[eé]bito|transferencia|gasto|gast[eé]|pagu[eé])\b/gi, '')
            .replace(/\s+/g, ' ')
            .trim();

        if (!cleanName) cleanName = category === 'extra' ? 'Ingreso' : 'Movimiento';
        cleanName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

        return { name: cleanName, amount, category, subcategory, paymentMethod };
    }

    function startVoiceInput() {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
            showToast('Tu navegador no soporta dictado por voz.', { type: 'warning' });
            return;
        }

        const btn = document.getElementById('btn-voice-input');
        if (activeRecognition) {
            activeRecognition.stop();
            return;
        }

        const recognition = new SpeechRec();
        recognition.lang = 'es-CO';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        activeRecognition = recognition;

        if (btn) btn.classList.add('bg-rose-600', 'text-white', 'animate-pulse');
        showToast('🎤 Escuchando... ej: "Almuerzo 18 mil Nequi"', { type: 'info', duration: 3000 });

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            const parsed = parseVoiceTranscript(transcript);

            document.getElementById('trans-name').value = parsed.name;
            document.getElementById('trans-cat').value = parsed.category;
            document.getElementById('trans-cat').dispatchEvent(new Event('change'));
            document.getElementById('trans-subcat').value = parsed.subcategory;
            document.getElementById('trans-payment').value = parsed.paymentMethod;
            if (parsed.amount > 0) {
                document.getElementById('trans-amount').value = formatCOP(parsed.amount).replace(/^[^\d]+/, '');
            }
            showToast(`🎤 Entendido: "${transcript}"`, { type: 'success', duration: 3000 });
        };

        recognition.onerror = () => {
            showToast('No se pudo escuchar el audio. Intenta de nuevo.', { type: 'warning' });
        };

        recognition.onend = () => {
            activeRecognition = null;
            if (btn) btn.classList.remove('bg-rose-600', 'text-white', 'animate-pulse');
        };

        recognition.start();
    }

    // =========================================
    // 2. CALENDARIO FINANCIERO DEL MES
    // =========================================
    function renderCalendar() {
        const state = getState();
        const date = getCurrentDate();
        const year = date.getFullYear();
        const month = date.getMonth();
        const summary = getMonthSummary(state, date);

        document.getElementById('calendar-month-title').innerText = `${MONTH_NAMES[month]} ${year}`;

        const byDay = {};
        summary.transactions.forEach(t => {
            const key = toDateInputValue(new Date(t.date));
            if (!byDay[key]) byDay[key] = { spent: 0, income: 0, items: [] };
            if (t.category === 'extra') byDay[key].income += t.amount;
            else byDay[key].spent += t.amount;
            byDay[key].items.push(t);
        });

        const maxDaySpent = Math.max(...Object.values(byDay).map(d => d.spent), 1);
        const firstWeekday = new Date(year, month, 1).getDay();
        const startOffset = firstWeekday === 0 ? 6 : firstWeekday - 1; // Lunes = 0
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        let cellsHtml = WEEKDAYS_SHORT.map(w => `<div class="text-center text-[10px] font-bold text-gray-400 py-1">${w}</div>`).join('');

        for (let i = 0; i < startOffset; i++) {
            cellsHtml += '<div></div>';
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const data = byDay[key];
            const isSelected = selectedCalendarDay === key;

            let bg = 'bg-gray-50 dark:bg-slate-800/40';
            if (data && data.spent > 0) {
                const ratio = data.spent / maxDaySpent;
                if (ratio > 0.65) bg = 'bg-rose-100 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800';
                else if (ratio > 0.25) bg = 'bg-amber-100/80 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800';
                else bg = 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800';
            } else if (data && data.income > 0) {
                bg = 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800';
            }

            cellsHtml += `
                <button type="button" data-cal-day="${key}" class="min-h-[52px] p-1 rounded-xl border ${isSelected ? 'ring-2 ring-indigo-500 border-indigo-500' : 'border-gray-200/70 dark:border-slate-800'} ${bg} flex flex-col items-center justify-between transition">
                    <span class="text-[11px] font-bold text-gray-700 dark:text-slate-200">${day}</span>
                    <div class="flex flex-col items-center leading-tight">
                        ${data && data.income > 0 ? `<span class="text-[8px] font-mono font-bold text-emerald-600 dark:text-emerald-400">+${data.income >= 1000 ? `${Math.round(data.income / 1000)}k` : data.income}</span>` : ''}
                        ${data && data.spent > 0 ? `<span class="text-[8px] font-mono font-bold text-rose-600 dark:text-rose-400">-${data.spent >= 1000 ? `${Math.round(data.spent / 1000)}k` : data.spent}</span>` : ''}
                    </div>
                </button>
            `;
        }

        document.getElementById('calendar-grid').innerHTML = cellsHtml;

        const detailEl = document.getElementById('calendar-day-detail');
        if (!selectedCalendarDay || !byDay[selectedCalendarDay]) {
            detailEl.innerHTML = `<p class="text-xs text-gray-400 text-center py-3">${selectedCalendarDay ? 'Sin movimientos en este día.' : 'Toca cualquier día para ver el detalle.'}</p>`;
            return;
        }

        const dayData = byDay[selectedCalendarDay];
        detailEl.innerHTML = `
            <div class="space-y-2">
                <div class="flex justify-between items-center text-xs font-bold border-b border-gray-200 dark:border-slate-700 pb-1.5">
                    <span class="dark:text-white">📅 ${selectedCalendarDay}</span>
                    <span class="font-mono text-[11px]">
                        ${dayData.income > 0 ? `<span class="text-emerald-500 mr-2">+$ ${formatCOP(dayData.income)}</span>` : ''}
                        ${dayData.spent > 0 ? `<span class="text-rose-500">-$ ${formatCOP(dayData.spent)}</span>` : ''}
                    </span>
                </div>
                ${dayData.items
                    .map(t => `
                        <div class="flex justify-between items-center text-xs py-1">
                            <span class="text-gray-700 dark:text-slate-200 truncate pr-2">${getIcon(t.name, t.category)} ${escapeHTML(t.name)}</span>
                            <span class="font-mono font-bold ${t.category === 'extra' ? 'text-emerald-500' : 'text-gray-600 dark:text-slate-300'}">
                                ${t.category === 'extra' ? '+' : '-'}$ ${formatCOP(t.amount)}
                            </span>
                        </div>
                    `)
                    .join('')}
            </div>
        `;
    }

    // =========================================
    // 3. LÍMITES POR SUBCATEGORÍA
    // =========================================
    function renderSubLimits() {
        const state = getState();
        const limits = state.subLimits || {};
        const summary = getMonthSummary(state, getCurrentDate());
        const listEl = document.getElementById('sublimits-list-ui');
        const entries = Object.entries(limits).filter(([, v]) => v > 0);

        if (entries.length === 0) {
            listEl.innerHTML = '<p class="text-center text-xs text-gray-400 py-5">No has definido topes por subcategoría aún.</p>';
            return;
        }

        listEl.innerHTML = entries
            .map(([sub, limit]) => {
                const spent = summary.bySubcategory[sub] || 0;
                const pct = Math.min(100, Math.round((spent / limit) * 100));
                const isOver = spent > limit;
                const isWarn = !isOver && pct >= 80;
                const barColor = isOver ? 'bg-rose-500' : isWarn ? 'bg-amber-500' : 'bg-indigo-500';
                return `
                    <div class="bg-gray-50 dark:bg-slate-800/60 p-3 rounded-xl border border-gray-200 dark:border-slate-700/70 space-y-1.5">
                        <div class="flex justify-between items-center">
                            <span class="text-xs font-bold dark:text-white">${escapeHTML(sub)}</span>
                            <div class="flex items-center gap-2">
                                <span class="font-mono text-[11px] font-bold ${isOver ? 'text-rose-500' : isWarn ? 'text-amber-500' : 'text-gray-500 dark:text-slate-300'}">${pct}%</span>
                                <button type="button" data-del-sublimit="${escapeHTML(sub)}" class="text-gray-400 hover:text-rose-500 text-xs">✕</button>
                            </div>
                        </div>
                        <div class="h-1.5 w-full bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div class="h-full ${barColor} transition-all" style="width: ${pct}%"></div>
                        </div>
                        <div class="flex justify-between text-[10px] font-mono text-gray-500 dark:text-slate-400">
                            <span>Gastado: $ ${formatCOP(spent)}</span>
                            <span>Tope: $ ${formatCOP(limit)}</span>
                        </div>
                    </div>
                `;
            })
            .join('');
    }

    function saveSubLimit() {
        const state = getState();
        const sub = document.getElementById('sublimit-select').value;
        const limit = parseClean(document.getElementById('sublimit-amount').value);
        if (!sub || limit <= 0) {
            showToast('Elige una subcategoría y un tope mayor a 0.', { type: 'warning' });
            return;
        }
        if (!state.subLimits) state.subLimits = {};
        state.subLimits[sub] = limit;
        document.getElementById('sublimit-amount').value = '';
        onStateChanged();
        renderSubLimits();
        showToast(`Tope guardado para ${sub}.`, { type: 'success' });
    }

    // =========================================
    // 4. CONVERSIÓN Y TASAS AUTOMÁTICAS EN VIVO
    // =========================================
    function convertAmountBetween(amount, fromCode, toCode, currencyCfg) {
        const cur = currencyCfg || { code: 'COP', usdRate: 4200, eurRate: 4550 };
        if (!fromCode || !toCode || fromCode === toCode) return Math.round(Number(amount) || 0);

        const usdRate = Number(cur.usdRate) || 4200;
        const eurRate = Number(cur.eurRate) || 4550;

        let inCOP = Number(amount) || 0;
        if (fromCode === 'USD') inCOP = inCOP * usdRate;
        else if (fromCode === 'EUR') inCOP = inCOP * eurRate;

        if (toCode === 'COP') return Math.round(inCOP);
        if (toCode === 'USD') return Math.round((inCOP / usdRate) * 100) / 100;
        if (toCode === 'EUR') return Math.round((inCOP / eurRate) * 100) / 100;
        return Math.round(inCOP);
    }

    function convertToMainCurrency(amount, inputCode, state) {
        const cur = state.currency || { code: 'COP', usdRate: 4200, eurRate: 4550 };
        return Math.round(convertAmountBetween(amount, inputCode, cur.code || 'COP', cur));
    }

    async function fetchLiveExchangeRates(state, silent = false) {
        if (!navigator.onLine) {
            if (!silent) showToast('Sin conexión: usando las últimas tasas guardadas.', { type: 'warning' });
            return false;
        }
        try {
            let usdInCop = 0;
            let eurInCop = 0;
            let sourceLabel = 'Mercado';

            // 1. Intentar TRM oficial de Colombia (Superfinanciera / datos.gov.co)
            try {
                const trmRes = await fetch('https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde%20DESC');
                if (trmRes.ok) {
                    const trmArr = await trmRes.json();
                    if (Array.isArray(trmArr) && trmArr[0] && parseFloat(trmArr[0].valor) > 0) {
                        usdInCop = Math.round(parseFloat(trmArr[0].valor));
                        sourceLabel = 'TRM oficial';
                    }
                }
            } catch { /* fallback abajo */ }

            // 2. Obtener relación EUR/USD y COP desde API de mercado actualizada a diario
            try {
                const mktRes = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json');
                if (mktRes.ok) {
                    const mktData = await mktRes.json();
                    const rates = mktData && mktData.usd;
                    if (rates) {
                        if (!usdInCop && rates.cop) usdInCop = Math.round(rates.cop);
                        if (rates.eur && usdInCop) eurInCop = Math.round(usdInCop / rates.eur);
                    }
                }
            } catch { /* fallback abajo */ }

            // 3. Fallback secundario si las anteriores fallan
            if (!usdInCop || !eurInCop) {
                const res = await fetch('https://open.er-api.com/v6/latest/USD');
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.rates && data.rates.COP && data.rates.EUR) {
                        if (!usdInCop) usdInCop = Math.round(data.rates.COP);
                        if (!eurInCop) eurInCop = Math.round(usdInCop / data.rates.EUR);
                    }
                }
            }

            if (!usdInCop || !eurInCop) throw new Error('No se obtuvieron tasas válidas');

            if (!state.currency) state.currency = { code: 'COP', usdRate: usdInCop, eurRate: eurInCop };
            state.currency.usdRate = usdInCop;
            state.currency.eurRate = eurInCop;
            state.currency.ratesSource = sourceLabel;
            state.currency.ratesDate = new Date().toISOString();

            updateCurrencyRateStatusUI(state);
            if (!silent) {
                showToast(`Tasa actualizada (${sourceLabel}): 1 USD = $${formatCOP(usdInCop)} COP · 1 EUR = $${formatCOP(eurInCop)} COP`, { type: 'success', duration: 3500 });
            }
            return true;
        } catch {
            if (!silent) showToast('No se pudo obtener la tasa en línea. Puedes ajustarla manualmente.', { type: 'warning' });
            return false;
        }
    }

    function updateCurrencyRateStatusUI(state) {
        const cur = (state && state.currency) || { code: 'COP', usdRate: 4200, eurRate: 4550 };
        const usdEl = document.getElementById('conf-usd-rate');
        const eurEl = document.getElementById('conf-eur-rate');
        const statusEl = document.getElementById('conf-rates-status');

        if (usdEl && document.activeElement !== usdEl) usdEl.value = cur.usdRate || 4200;
        if (eurEl && document.activeElement !== eurEl) eurEl.value = cur.eurRate || 4550;
        if (statusEl) {
            const src = cur.ratesSource ? `${cur.ratesSource}` : 'Referencia';
            const dateStr = cur.ratesDate
                ? new Date(cur.ratesDate).toLocaleDateString('es-CO')
                : 'sin actualizar';
            statusEl.innerText = `💵 1 USD = $ ${formatCOP(cur.usdRate || 4200)} COP  ·  💶 1 EUR = $ ${formatCOP(cur.eurRate || 4550)} COP (${src} · ${dateStr})`;
        }
    }

    function convertEntireStateCurrency(state, oldCode, newCode) {
        if (oldCode === newCode) return;
        const conv = (v) => Math.round(convertAmountBetween(v, oldCode, newCode, state.currency));

        if (state.monthlyBudgets) {
            Object.keys(state.monthlyBudgets).forEach(k => {
                const b = state.monthlyBudgets[k];
                b.income = conv(b.income);
                b.mNeeds = conv(b.mNeeds);
                b.mWants = conv(b.mWants);
                b.mSavings = conv(b.mSavings);
            });
        }
        (state.transactions || []).forEach(t => {
            t.amount = conv(t.amount);
            if (t.baseAmount !== undefined) t.baseAmount = conv(t.baseAmount);
            if (t.tax) t.tax = conv(t.tax);
        });
        (state.debts || []).forEach(d => {
            d.total = conv(d.total);
            d.paid = conv(d.paid);
            (d.payments || []).forEach(p => { p.amount = conv(p.amount); });
        });
        (state.goals || []).forEach(g => {
            g.target = conv(g.target);
            g.saved = conv(g.saved);
        });
        (state.recurring || []).forEach(r => { r.amount = conv(r.amount); });
        (state.quickExpenses || []).forEach(q => { q.amount = conv(q.amount); });
        (state.transfers || []).forEach(tr => { tr.amount = conv(tr.amount); });
        if (state.walletAdjustments) {
            Object.keys(state.walletAdjustments).forEach(w => {
                state.walletAdjustments[w] = conv(state.walletAdjustments[w]);
            });
        }
        if (state.subLimits) {
            Object.keys(state.subLimits).forEach(s => {
                state.subLimits[s] = conv(state.subLimits[s]);
            });
        }
        if (state.creditCard && state.creditCard.limit) {
            state.creditCard.limit = conv(state.creditCard.limit);
        }
    }

    // =========================================
    // 5. EVOLUCIÓN POR CONCEPTO (6 MESES) Y PERFILES RÁPIDOS
    // =========================================
    function renderConceptTrend(selectedName) {
        const state = getState();
        const selectEl = document.getElementById('trend-concept-select');
        const chartEl = document.getElementById('trend-chart');
        const statsEl = document.getElementById('trend-stats');

        const expenseNames = Array.from(
            new Set((state.transactions || []).filter(t => t.category !== 'extra' && t.name).map(t => t.name))
        ).sort((a, b) => a.localeCompare(b));

        if (expenseNames.length === 0) {
            selectEl.innerHTML = '<option value="">Sin conceptos aún</option>';
            chartEl.innerHTML = '';
            statsEl.innerHTML = '<p class="text-xs text-gray-400 text-center py-4">Registra algunos gastos para analizar cómo cambia su precio en el tiempo.</p>';
            return;
        }

        const current = selectedName && expenseNames.includes(selectedName) ? selectedName : expenseNames[0];
        selectEl.innerHTML = expenseNames
            .map(n => `<option value="${escapeHTML(n)}" ${n === current ? 'selected' : ''}>${escapeHTML(n)}</option>`)
            .join('');

        const refDate = getCurrentDate();
        const months = [];
        for (let offset = 5; offset >= 0; offset--) {
            const d = new Date(refDate.getFullYear(), refDate.getMonth() - offset, 1);
            const matches = (state.transactions || []).filter(t => {
                const td = new Date(t.date);
                return (
                    t.category !== 'extra' &&
                    (t.name || '').toLowerCase() === current.toLowerCase() &&
                    td.getMonth() === d.getMonth() &&
                    td.getFullYear() === d.getFullYear()
                );
            });
            const total = matches.reduce((a, t) => a + t.amount, 0);
            const avg = matches.length ? Math.round(total / matches.length) : 0;
            months.push({ label: MONTH_NAMES[d.getMonth()].slice(0, 3), total, avg, count: matches.length });
        }

        const maxVal = Math.max(...months.map(m => m.total), 1);
        chartEl.innerHTML = months
            .map(m => {
                const h = m.total > 0 ? Math.max(10, Math.round((m.total / maxVal) * 100)) : 4;
                return `
                    <div class="flex flex-col items-center gap-1 flex-1" title="${m.label}: Total $${formatCOP(m.total)} (${m.count} reg.)">
                        <span class="text-[9px] font-mono text-gray-400">${m.total > 0 ? (m.total >= 1000 ? `${Math.round(m.total / 1000)}k` : m.total) : ''}</span>
                        <div class="w-full h-24 flex items-end bg-gray-100 dark:bg-slate-800 rounded-md p-0.5">
                            <div class="w-full rounded-sm ${m.total > 0 ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-slate-700'}" style="height: ${h}%"></div>
                        </div>
                        <span class="text-[10px] font-bold text-gray-500 dark:text-slate-400">${m.label}</span>
                    </div>
                `;
            })
            .join('');

        const nonZero = months.filter(m => m.total > 0);
        const total6m = nonZero.reduce((a, m) => a + m.total, 0);
        let diffText = 'Registra este concepto en al menos 2 meses para medir su variación de precio.';
        if (nonZero.length >= 2) {
            const first = nonZero[0].avg;
            const last = nonZero[nonZero.length - 1].avg;
            const diffPct = first > 0 ? (((last - first) / first) * 100).toFixed(1) : 0;
            diffText = last > first
                ? `📈 El precio promedio subió <strong>+${diffPct}%</strong> (de $${formatCOP(first)} a $${formatCOP(last)}).`
                : last < first
                ? `📉 El precio promedio bajó <strong>${diffPct}%</strong> (de $${formatCOP(first)} a $${formatCOP(last)}).`
                : `⚖️ El precio promedio se mantuvo estable en <strong>$${formatCOP(last)}</strong>.`;
        }

        statsEl.innerHTML = `
            <p class="text-xs text-gray-700 dark:text-slate-200">${diffText}</p>
            <p class="text-[11px] text-gray-400 mt-1">Total acumulado en 6 meses: <strong class="font-mono text-gray-700 dark:text-slate-200">$ ${formatCOP(total6m)}</strong></p>
        `;
    }

    function openConceptTrendModal() {
        renderConceptTrend();
        document.getElementById('modal-concept-trend').classList.remove('hidden');
    }

    function applyUserProfile(profileId) {
        const state = getState();
        const profiles = {
            independent: {
                label: 'Independiente / Diario',
                incomeMode: 'variable',
                quick: [
                    { id: 101, name: 'Ingreso diario', amount: 65000, category: 'extra', subcategory: 'Ingreso / Ventas', paymentMethod: 'Efectivo' },
                    { id: 102, name: 'Almuerzo', amount: 16000, category: 'needs', subcategory: 'Alimentación', paymentMethod: 'Nequi / Daviplata' },
                    { id: 103, name: 'Pasaje', amount: 3200, category: 'needs', subcategory: 'Transporte', paymentMethod: 'Efectivo' },
                    { id: 104, name: 'Café', amount: 3500, category: 'wants', subcategory: 'Café / Antojos', paymentMethod: 'Efectivo' }
                ],
                concepts: ['Ingreso diario', 'Venta', 'Almuerzo', 'Transporte', 'Mercado', 'Internet', 'Arriendo']
            },
            employee: {
                label: 'Empleado Mensual',
                incomeMode: 'fixed',
                quick: [
                    { id: 201, name: 'Almuerzo', amount: 16000, category: 'needs', subcategory: 'Alimentación', paymentMethod: 'Débito' },
                    { id: 202, name: 'Transporte', amount: 3200, category: 'needs', subcategory: 'Transporte', paymentMethod: 'Efectivo' },
                    { id: 203, name: 'Café', amount: 4500, category: 'wants', subcategory: 'Café / Antojos', paymentMethod: 'Nequi / Daviplata' }
                ],
                concepts: ['Arriendo', 'Mercado', 'Luz', 'Agua', 'Internet', 'Celular', 'Almuerzo', 'Transporte', 'Ahorro']
            },
            student: {
                label: 'Estudiante',
                incomeMode: 'variable',
                quick: [
                    { id: 301, name: 'Mesada / Apoyo', amount: 50000, category: 'extra', subcategory: 'Ingreso / Ventas', paymentMethod: 'Nequi / Daviplata' },
                    { id: 302, name: 'Pasaje', amount: 3200, category: 'needs', subcategory: 'Transporte', paymentMethod: 'Efectivo' },
                    { id: 303, name: 'Almuerzo U', amount: 12000, category: 'needs', subcategory: 'Alimentación', paymentMethod: 'Efectivo' },
                    { id: 304, name: 'Copias / Café', amount: 3000, category: 'wants', subcategory: 'Educación', paymentMethod: 'Efectivo' }
                ],
                concepts: ['Mesada', 'Pasaje', 'Almuerzo', 'Fotocopias', 'Libros', 'Internet', 'Salida']
            }
        };

        const p = profiles[profileId];
        if (!p) return;

        state.quickExpenses = p.quick.map(q => ({ ...q }));
        p.concepts.forEach(c => {
            if (!state.concepts.includes(c)) state.concepts.push(c);
        });

        const modeBtn = document.getElementById(p.incomeMode === 'fixed' ? 'btn-mode-fixed' : 'btn-mode-variable');
        if (modeBtn) modeBtn.click();

        onStateChanged();
        showToast(`🧭 Perfil "${p.label}" aplicado.`, { type: 'success' });
    }

    // =========================================
    // EVENTOS E INICIALIZACIÓN
    // =========================================
    function openCalendarModal() {
        selectedCalendarDay = toDateInputValue(new Date());
        renderCalendar();
        document.getElementById('modal-calendar').classList.remove('hidden');
    }

    function openSubLimitsModal() {
        renderSubLimits();
        document.getElementById('modal-sublimits').classList.remove('hidden');
    }

    function closeExtraModals() {
        ['modal-calendar', 'modal-sublimits', 'modal-concept-trend'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('hidden');
        });
    }

    function init(hooks) {
        getState = hooks.getState;
        getCurrentDate = hooks.getCurrentDate;
        onStateChanged = hooks.onStateChanged;

        const subSel = document.getElementById('sublimit-select');
        if (subSel) {
            subSel.innerHTML = SUBCATEGORIES.filter(s => s !== 'Ingreso / Ventas')
                .map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`)
                .join('');
        }

        document.getElementById('btn-voice-input').addEventListener('click', startVoiceInput);
        document.getElementById('btn-open-calendar').addEventListener('click', openCalendarModal);
        document.getElementById('btn-close-calendar').addEventListener('click', () => document.getElementById('modal-calendar').classList.add('hidden'));
        document.getElementById('calendar-grid').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-cal-day]');
            if (!btn) return;
            selectedCalendarDay = btn.dataset.calDay;
            renderCalendar();
        });

        document.getElementById('btn-open-sublimits').addEventListener('click', openSubLimitsModal);
        document.getElementById('btn-close-sublimits').addEventListener('click', () => document.getElementById('modal-sublimits').classList.add('hidden'));
        document.getElementById('sublimit-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('btn-save-sublimit').addEventListener('click', saveSubLimit);
        document.getElementById('sublimits-list-ui').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-del-sublimit]');
            if (!btn) return;
            const state = getState();
            if (state.subLimits) delete state.subLimits[btn.dataset.delSublimit];
            onStateChanged();
            renderSubLimits();
        });

        document.getElementById('btn-open-trend').addEventListener('click', openConceptTrendModal);
        document.getElementById('btn-close-trend').addEventListener('click', () => document.getElementById('modal-concept-trend').classList.add('hidden'));
        document.getElementById('trend-concept-select').addEventListener('change', (e) => renderConceptTrend(e.target.value));

        document.querySelectorAll('[data-profile-id]').forEach(btn => {
            btn.addEventListener('click', () => applyUserProfile(btn.dataset.profileId));
        });

        ['modal-calendar', 'modal-sublimits', 'modal-concept-trend'].forEach(id => {
            const el = document.getElementById(id);
            el.addEventListener('click', (e) => {
                if (e.target === el) el.classList.add('hidden');
            });
        });
    }

    Finanzas.extras = {
        init,
        openCalendarModal,
        openSubLimitsModal,
        openConceptTrendModal,
        applyUserProfile,
        closeExtraModals,
        convertToMainCurrency,
        fetchLiveExchangeRates,
        updateCurrencyRateStatusUI,
        convertEntireStateCurrency
    };
})();
