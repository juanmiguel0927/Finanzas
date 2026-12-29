(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const {
        DB_KEY,
        OLD_KEYS,
        DEFAULT_BUDGET,
        DEFAULT_QUICK_EXPENSES,
        IDEAL_FINANCIAL,
        ANT_EXPENSE_THRESHOLD
    } = Finanzas.CONSTANTS;
    const { getMonthKey, toDateInputValue } = Finanzas.utils;

    function createInitialState() {
        return {
            monthlyBudgets: {},
            defaultConfig: { ...DEFAULT_BUDGET },
            transactions: [],
            concepts: [],
            recurring: [],
            quickExpenses: DEFAULT_QUICK_EXPENSES.map(q => ({ ...q })),
            debts: [],
            goals: [],
            walletAdjustments: {},
            transfers: [],
            creditCard: { limit: 0, cutDay: 15, payDay: 30 },
            subLimits: {},
            currency: { code: 'COP', usdRate: 4200, eurRate: 4550 },
            updatedAt: new Date().toISOString(),
            privacyMode: false,
            pinCode: '',
            isDark: false,
            taxRate: 4
        };
    }

    function loadData() {
        const masterData = localStorage.getItem(DB_KEY);
        if (masterData) {
            try {
                const parsed = JSON.parse(masterData);
                return { ...createInitialState(), ...parsed };
            } catch (err) {
                console.error('Error al leer datos guardados:', err);
            }
        }

        for (const oldKey of OLD_KEYS) {
            const oldData = localStorage.getItem(oldKey);
            if (oldData) {
                try {
                    const parsed = JSON.parse(oldData);
                    if (!parsed.monthlyBudgets) parsed.monthlyBudgets = {};
                    return { ...createInitialState(), ...parsed };
                } catch (err) {
                    console.error('Error al migrar datos de', oldKey, err);
                }
            }
        }

        return createInitialState();
    }

    function saveData(state, keepTimestamp = false) {
        if (!keepTimestamp) {
            state.updatedAt = new Date().toISOString();
        }
        localStorage.setItem(DB_KEY, JSON.stringify(state));
    }

    function clearAllData() {
        localStorage.removeItem(DB_KEY);
    }

    function getPreviousMonthDate(date) {
        return new Date(date.getFullYear(), date.getMonth() - 1, 1);
    }

    // Calcula porcentajes adaptativos según el historial real de uso (últimos 3 meses o mes actual)
    function computeAdaptiveDistribution(state, referenceDate) {
        const totals = { needs: 0, wants: 0, savings: 0 };
        let grandTotal = 0;

        for (let offset = 0; offset <= 3; offset++) {
            const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1);
            const monthTx = getMonthTransactions(state, d);
            monthTx.forEach(t => {
                if (t.category === 'needs' || t.category === 'wants' || t.category === 'savings') {
                    totals[t.category] += t.amount;
                    grandTotal += t.amount;
                }
            });
        }

        if (grandTotal <= 0) {
            return {
                pNeeds: IDEAL_FINANCIAL.pNeeds,
                pWants: IDEAL_FINANCIAL.pWants,
                pSavings: IDEAL_FINANCIAL.pSavings,
                isFromUsage: false
            };
        }

        const pNeeds = Math.round((totals.needs / grandTotal) * 100);
        const pWants = Math.round((totals.wants / grandTotal) * 100);
        const pSavings = Math.max(0, 100 - pNeeds - pWants);

        return { pNeeds, pWants, pSavings, isFromUsage: true };
    }

    function getMonthlyBudget(state, date) {
        const key = getMonthKey(date);
        const stored = state.monthlyBudgets && state.monthlyBudgets[key];
        if (!stored) {
            const adaptive = computeAdaptiveDistribution(state, date);
            return {
                income: 0,
                incomeMode: 'variable',
                mNeeds: 0,
                mWants: 0,
                mSavings: 0,
                pNeeds: adaptive.pNeeds,
                pWants: adaptive.pWants,
                pSavings: adaptive.pSavings,
                autoMode: true
            };
        }

        const incomeMode = stored.incomeMode || (stored.income > 0 ? 'fixed' : 'variable');

        if (stored.autoMode) {
            const adaptive = computeAdaptiveDistribution(state, date);
            const inc = stored.income || 0;
            return {
                ...stored,
                incomeMode,
                pNeeds: adaptive.pNeeds,
                pWants: adaptive.pWants,
                pSavings: adaptive.pSavings,
                mNeeds: Math.round(inc * (adaptive.pNeeds / 100)),
                mWants: Math.round(inc * (adaptive.pWants / 100)),
                mSavings: Math.round(inc * (adaptive.pSavings / 100)),
                autoMode: true
            };
        }

        return { ...stored, incomeMode };
    }

    function hasPreviousMonthBudget(state, date) {
        const prevKey = getMonthKey(getPreviousMonthDate(date));
        return Boolean(
            state.monthlyBudgets &&
            state.monthlyBudgets[prevKey] &&
            state.monthlyBudgets[prevKey].income > 0
        );
    }

    function copyPreviousMonthBudget(state, date) {
        const prevKey = getMonthKey(getPreviousMonthDate(date));
        const currKey = getMonthKey(date);
        const prevBudget = state.monthlyBudgets && state.monthlyBudgets[prevKey];
        if (!prevBudget || prevBudget.income <= 0) return false;
        if (!state.monthlyBudgets) state.monthlyBudgets = {};
        state.monthlyBudgets[currKey] = { ...prevBudget };
        return true;
    }

    function getMonthTransactions(state, date) {
        const targetMonth = date.getMonth();
        const targetYear = date.getFullYear();
        return state.transactions
            .filter(t => {
                const d = new Date(t.date);
                return d.getMonth() === targetMonth && d.getFullYear() === targetYear;
            })
            .sort((a, b) => new Date(b.date) - new Date(a.date) || b.id - a.id);
    }

    function getMonthSummary(state, date) {
        const budget = getMonthlyBudget(state, date);
        const transactions = getMonthTransactions(state, date);
        const spent = { needs: 0, wants: 0, savings: 0, extra: 0 };
        const byWeekday = [0, 0, 0, 0, 0, 0, 0]; // Lun=0 ... Dom=6
        const bySubcategory = {};
        const byPaymentMethod = {};
        const byConcept = {};

        let totalSpent = 0;
        let totalExtra = 0;
        let incomeCount = 0;
        let totalTax = 0;
        let antCount = 0;
        let antTotal = 0;
        let todaySpent = 0;
        let todayIncome = 0;

        const todayKey = toDateInputValue(new Date());

        transactions.forEach(t => {
            if (t.tax) totalTax += t.tax;
            const d = new Date(t.date);
            const dayKey = toDateInputValue(d);

            if (t.category === 'extra') {
                totalExtra += t.amount;
                incomeCount++;
                if (dayKey === todayKey) todayIncome += t.amount;
                return;
            }

            spent[t.category] = (spent[t.category] || 0) + t.amount;
            totalSpent += t.amount;

            // Lun=0 .. Dom=6
            const jsDay = d.getDay();
            const weekdayIdx = jsDay === 0 ? 6 : jsDay - 1;
            byWeekday[weekdayIdx] += t.amount;

            const sub = t.subcategory || 'Otros';
            bySubcategory[sub] = (bySubcategory[sub] || 0) + t.amount;

            const pm = t.paymentMethod || 'Efectivo';
            byPaymentMethod[pm] = (byPaymentMethod[pm] || 0) + t.amount;

            const cname = t.name || 'Sin nombre';
            byConcept[cname] = (byConcept[cname] || 0) + t.amount;

            if (t.amount <= ANT_EXPENSE_THRESHOLD && t.category !== 'savings') {
                antCount++;
                antTotal += t.amount;
            }

            if (dayKey === todayKey) {
                todaySpent += t.amount;
            }
        });

        const totalIncome = budget.income + totalExtra;
        const balance = totalIncome - totalSpent;

        // Si el ingreso es variable (diario/semanal) o no hay sueldo fijo, los topes se calculan sobre las entradas reales
        const isVariableIncome = budget.incomeMode === 'variable' || budget.income === 0;
        const effectiveBudget = isVariableIncome
            ? {
                  ...budget,
                  mNeeds: Math.round(totalIncome * ((budget.pNeeds || 0) / 100)),
                  mWants: Math.round(totalIncome * ((budget.pWants || 0) / 100)),
                  mSavings: Math.round(totalIncome * ((budget.pSavings || 0) / 100))
              }
            : budget;

        // Cálculo de presupuesto diario
        const now = new Date();
        const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
        const isCurrentMonth =
            now.getMonth() === date.getMonth() && now.getFullYear() === date.getFullYear();
        const elapsedDays = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
        const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : daysInMonth;
        const dailyAllowance = balance > 0 ? Math.floor(balance / remainingDays) : 0;

        // Proyección predictiva de fin de mes
        const avgDailySpend = totalSpent > 0 ? totalSpent / elapsedDays : 0;
        const projectedTotalSpent = Math.round(avgDailySpend * daysInMonth);
        const projectedEndBalance = totalIncome - projectedTotalSpent;
        let runOutDay = null;
        if (isCurrentMonth && avgDailySpend > 0 && balance > 0 && projectedEndBalance < 0) {
            const daysUntilZero = Math.floor(balance / avgDailySpend);
            const candidate = now.getDate() + daysUntilZero;
            if (candidate <= daysInMonth) runOutDay = candidate;
        }

        // Top 3 conceptos
        const topConcepts = Object.entries(byConcept)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([name, amount]) => ({ name, amount }));

        return {
            budget: effectiveBudget,
            isVariableIncome,
            transactions,
            spent,
            totalIncome,
            totalSpent,
            totalExtra,
            incomeCount,
            todayIncome,
            totalTax,
            balance,
            byWeekday,
            bySubcategory,
            byPaymentMethod,
            topConcepts,
            antCount,
            antTotal,
            todaySpent,
            daysInMonth,
            remainingDays,
            isCurrentMonth,
            dailyAllowance,
            avgDailySpend,
            projectedTotalSpent,
            projectedEndBalance,
            runOutDay
        };
    }

    // Genera informe mensual comparativo (qué cambió respecto al mes anterior)
    function getMonthlyChangeReport(state, currentDate) {
        const curr = getMonthSummary(state, currentDate);
        const prevDate = getPreviousMonthDate(currentDate);
        const prev = getMonthSummary(state, prevDate);

        const diffSpent = curr.totalSpent - prev.totalSpent;
        const diffSpentPct = prev.totalSpent > 0 ? (diffSpent / prev.totalSpent) * 100 : null;

        const categories = ['needs', 'wants', 'savings'].map(cat => {
            const currAmt = curr.spent[cat];
            const prevAmt = prev.spent[cat];
            const currPct = curr.totalSpent > 0 ? (currAmt / curr.totalSpent) * 100 : 0;
            const prevPct = prev.totalSpent > 0 ? (prevAmt / prev.totalSpent) * 100 : 0;
            return {
                cat,
                currAmt,
                prevAmt,
                diffAmt: currAmt - prevAmt,
                currPct,
                prevPct,
                diffPctPoints: currPct - prevPct
            };
        });

        // Subcategorías con mayor cambio
        const allSubs = new Set([...Object.keys(curr.bySubcategory), ...Object.keys(prev.bySubcategory)]);
        const subChanges = Array.from(allSubs)
            .map(sub => ({
                sub,
                currAmt: curr.bySubcategory[sub] || 0,
                prevAmt: prev.bySubcategory[sub] || 0,
                diff: (curr.bySubcategory[sub] || 0) - (prev.bySubcategory[sub] || 0)
            }))
            .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
            .slice(0, 4);

        return { curr, prev, prevDate, diffSpent, diffSpentPct, categories, subChanges };
    }

    // Calcula qué tan cerca está el usuario del ideal financiero (50/30/20 sobre el ingreso)
    function getFinancialIdealAnalysis(state, currentDate) {
        const summary = getMonthSummary(state, currentDate);
        const base = summary.totalIncome > 0 ? summary.totalIncome : summary.totalSpent;

        if (base <= 0) {
            return { hasData: false, score: 0, base: 0, items: [] };
        }

        const realP = {
            needs: (summary.spent.needs / base) * 100,
            wants: (summary.spent.wants / base) * 100,
            savings: (summary.spent.savings / base) * 100
        };

        const idealMoney = {
            needs: base * (IDEAL_FINANCIAL.pNeeds / 100),
            wants: base * (IDEAL_FINANCIAL.pWants / 100),
            savings: base * (IDEAL_FINANCIAL.pSavings / 100)
        };

        const items = [
            {
                key: 'needs',
                label: 'Fijos',
                idealPct: IDEAL_FINANCIAL.pNeeds,
                realPct: realP.needs,
                realAmt: summary.spent.needs,
                idealAmt: idealMoney.needs,
                // Para fijos, el ideal es <= 50%
                isGood: realP.needs <= IDEAL_FINANCIAL.pNeeds,
                gapMoney: Math.max(0, summary.spent.needs - idealMoney.needs),
                gapPct: Math.max(0, realP.needs - IDEAL_FINANCIAL.pNeeds),
                advice: realP.needs <= IDEAL_FINANCIAL.pNeeds
                    ? '¡Excelente! Tus gastos fijos están dentro del límite saludable (≤ 50%).'
                    : `Te pasas por`
            },
            {
                key: 'wants',
                label: 'Gustos',
                idealPct: IDEAL_FINANCIAL.pWants,
                realPct: realP.wants,
                realAmt: summary.spent.wants,
                idealAmt: idealMoney.wants,
                // Para gustos, el ideal es <= 30%
                isGood: realP.wants <= IDEAL_FINANCIAL.pWants,
                gapMoney: Math.max(0, summary.spent.wants - idealMoney.wants),
                gapPct: Math.max(0, realP.wants - IDEAL_FINANCIAL.pWants),
                advice: realP.wants <= IDEAL_FINANCIAL.pWants
                    ? '¡Bien! Controlas tus gustos dentro del 30% ideal.'
                    : `Necesitas reducir`
            },
            {
                key: 'savings',
                label: 'Ahorro',
                idealPct: IDEAL_FINANCIAL.pSavings,
                realPct: realP.savings,
                realAmt: summary.spent.savings,
                idealAmt: idealMoney.savings,
                // Para ahorro, el ideal es >= 20%
                isGood: realP.savings >= IDEAL_FINANCIAL.pSavings,
                gapMoney: Math.max(0, idealMoney.savings - summary.spent.savings),
                gapPct: Math.max(0, IDEAL_FINANCIAL.pSavings - realP.savings),
                advice: realP.savings >= IDEAL_FINANCIAL.pSavings
                    ? '¡Meta lograda! Estás ahorrando al menos el 20% ideal.'
                    : `Te falta ahorrar`
            }
        ];

        // Puntaje 0-100 según desviación del ideal
        const penalty =
            Math.max(0, realP.needs - 50) * 1.3 +
            Math.max(0, realP.wants - 30) * 1.3 +
            Math.max(0, 20 - realP.savings) * 2.0;
        const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));

        return { hasData: true, score, base, items, summary };
    }

    function exportBackup(state) {
        const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state, null, 2));
        const anchor = document.createElement('a');
        anchor.href = dataStr;
        anchor.download = `finanzas-backup-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click();
    }

    function parseBackupFile(file, onSuccess, onError) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target.result);
                if (!parsed || typeof parsed !== 'object') throw new Error('Formato inválido');
                onSuccess({ ...createInitialState(), ...parsed });
            } catch (err) {
                onError(err);
            }
        };
        reader.readAsText(file);
    }

    Finanzas.storage = {
        createInitialState,
        loadData,
        saveData,
        clearAllData,
        getPreviousMonthDate,
        computeAdaptiveDistribution,
        getMonthlyBudget,
        hasPreviousMonthBudget,
        copyPreviousMonthBudget,
        getMonthTransactions,
        getMonthSummary,
        getMonthlyChangeReport,
        getFinancialIdealAnalysis,
        exportBackup,
        parseBackupFile
    };
})();
