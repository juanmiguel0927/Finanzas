(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { INTRO_DURATION_MS, DEFAULT_QUICK_EXPENSES } = Finanzas.CONSTANTS;
    const {
        setActiveCurrency,
        formatCOP,
        parseClean,
        formatInput,
        getMonthKey,
        toDateInputValue,
        parseDateInputValue,
        compressReceiptImage
    } = Finanzas.utils;
    const {
        loadData,
        saveData,
        clearAllData,
        computeAdaptiveDistribution,
        getMonthlyBudget,
        hasPreviousMonthBudget,
        copyPreviousMonthBudget,
        getMonthTransactions,
        exportBackup,
        parseBackupFile
    } = Finanzas.storage;
    const {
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
    } = Finanzas.ui;
    const { generatePDF, exportCSV } = Finanzas.pdf;
    const drive = Finanzas.drive;

    let state = null;
    let currentDate = new Date();
    let currentFilter = 'all';
    let searchQuery = '';
    let editingTransId = null;
    let editingQuickId = null;
    let pendingReceiptDataUrl = '';
    let editReceiptDataUrl = '';
    let configIncomeMode = 'variable';
    let deferredInstallPrompt = null;
    let introFinished = false;
    let installModalDismissed = false;

    function render() {
        renderAll(state, currentDate, currentFilter, searchQuery);
        if (Finanzas.wealth) Finanzas.wealth.renderReminders();
    }

    function refreshDriveUI() {
        updateDriveUI(drive.getSavedConfig(), drive.isConnected());
    }

    function saveAndRender() {
        saveData(state);
        render();
        drive.scheduleAutoSync(
            state,
            () => refreshDriveUI(),
            async () => {
                const wantCloud = await showConfirm({
                    title: 'Datos más recientes en Drive',
                    message: 'Otro dispositivo subió cambios más nuevos a tu Google Drive. ¿Deseas descargarlos para no perderlos?',
                    confirmText: 'Descargar de Drive'
                });
                if (wantCloud) {
                    handleDriveDownload(true);
                } else {
                    handleDriveUpload();
                }
            }
        );
    }

    function syncDefaultTransactionDate() {
        const dateInput = document.getElementById('trans-date');
        if (!dateInput) return;
        const today = new Date();
        const isCurrentMonth =
            today.getMonth() === currentDate.getMonth() &&
            today.getFullYear() === currentDate.getFullYear();
        dateInput.value = toDateInputValue(
            isCurrentMonth ? today : new Date(currentDate.getFullYear(), currentDate.getMonth(), 1)
        );
    }

    // --- INTRO OBLIGATORIO (SIN OMITIR) ---
    function runMandatoryIntro(onComplete) {
        const splash = document.getElementById('intro-splash');
        if (!splash) {
            onComplete();
            return;
        }
        document.body.classList.add('overflow-hidden');
        setTimeout(() => {
            splash.classList.add('intro-exit');
            document.body.classList.remove('overflow-hidden');
            setTimeout(() => {
                splash.remove();
                onComplete();
            }, 600);
        }, INTRO_DURATION_MS);
    }

    // --- PWA SERVICE WORKER, INSTALACIÓN (ANDROID / IPHONE) & GOOGLE DRIVE ---
    function registerServiceWorker() {
        if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
            navigator.serviceWorker.register('./sw.js').catch((err) => {
                console.warn('Service Worker no registrado:', err);
            });
        }
    }

    const INSTALLED_FLAG_KEY = 'finanzas_pwa_installed';

    function isAppInstalled() {
        return (
            window.matchMedia('(display-mode: standalone)').matches ||
            window.navigator.standalone === true
        );
    }

    async function getInstallStatus() {
        if (isAppInstalled()) {
            localStorage.setItem(INSTALLED_FLAG_KEY, '1');
            return { installed: true, inBrowserTab: false };
        }

        if (typeof navigator.getInstalledRelatedApps === 'function') {
            try {
                const related = await navigator.getInstalledRelatedApps();
                if (Array.isArray(related) && related.length > 0) {
                    localStorage.setItem(INSTALLED_FLAG_KEY, '1');
                    return { installed: true, inBrowserTab: true };
                }
            } catch { /* ignorar si no soportado */ }
        }

        // Si el navegador no disparó beforeinstallprompt y ya fue instalada antes, no insistir con el modal
        if (!deferredInstallPrompt && localStorage.getItem(INSTALLED_FLAG_KEY) === '1') {
            return { installed: true, inBrowserTab: true };
        }

        return { installed: false, inBrowserTab: true };
    }

    function isIOSDevice() {
        return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }

    function openInstallModal() {
        if (isAppInstalled()) return;
        const ios = isIOSDevice();
        const hasNative = Boolean(deferredInstallPrompt);

        document.getElementById('install-native-wrap').classList.toggle('hidden', !hasNative);
        document.getElementById('install-steps-ios').classList.toggle('hidden', hasNative || !ios);
        document.getElementById('install-steps-android').classList.toggle('hidden', hasNative || ios);
        document.getElementById('install-guide-subtitle').innerText = hasNative
            ? 'Instalación rápida en 1 toque'
            : (ios ? 'En iPhone / iPad (Safari)' : 'En Android / Navegador');

        document.getElementById('modal-install-guide').classList.remove('hidden');
    }

    function setupInstallExperience() {
        const installBtn = document.getElementById('btn-install-app');
        if (!installBtn) return;

        if (isAppInstalled()) {
            localStorage.setItem(INSTALLED_FLAG_KEY, '1');
            installBtn.classList.add('hidden');
            return;
        }

        // En iOS (Safari no tiene beforeinstallprompt), mostrar botón en el header mientras no esté en modo app
        if (isIOSDevice()) {
            installBtn.classList.remove('hidden');
        } else {
            // En Android/PC, mantener oculto hasta que el navegador confirme con beforeinstallprompt que NO está instalada
            installBtn.classList.add('hidden');
        }

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            deferredInstallPrompt = e;
            // Confirmado por el navegador: la app NO está instalada
            localStorage.removeItem(INSTALLED_FLAG_KEY);
            installBtn.classList.remove('hidden');

            if (introFinished && !installModalDismissed) {
                openInstallModal();
            }
        });

        window.addEventListener('appinstalled', () => {
            deferredInstallPrompt = null;
            localStorage.setItem(INSTALLED_FLAG_KEY, '1');
            installBtn.classList.add('hidden');
            document.getElementById('modal-install-guide').classList.add('hidden');
            showToast('¡Finanzas instalada! Ábrela desde tu pantalla de inicio.', { type: 'success', duration: 4000 });
        });

        installBtn.addEventListener('click', () => {
            openInstallModal();
        });

        document.getElementById('btn-trigger-native-install').addEventListener('click', async () => {
            if (!deferredInstallPrompt) return;
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            if (choice.outcome === 'accepted') {
                deferredInstallPrompt = null;
                localStorage.setItem(INSTALLED_FLAG_KEY, '1');
                installBtn.classList.add('hidden');
                document.getElementById('modal-install-guide').classList.add('hidden');
            }
        });
    }

    function openDriveModal() {
        refreshDriveUI();
        document.getElementById('modal-drive').classList.remove('hidden');
    }

    function closeDriveModal() {
        document.getElementById('modal-drive').classList.add('hidden');
    }

    async function handleDriveConnect() {
        try {
            showToast('Abriendo selector de cuenta de Google...', { type: 'info', duration: 2200 });
            const cfg = await drive.connect();
            refreshDriveUI();
            showToast(`Conectado a ${cfg.email}.`, { type: 'success' });

            if (cfg.fileId) {
                const wantRestore = await showConfirm({
                    title: 'Respaldo encontrado en Drive',
                    message: 'Esta cuenta ya tiene datos guardados en Google Drive. ¿Deseas descargarlos y reemplazar los datos locales?',
                    confirmText: 'Descargar de Drive'
                });
                if (wantRestore) {
                    await handleDriveDownload(true);
                    return;
                }
            }
            await handleDriveUpload();
        } catch (err) {
            showToast(err.message || 'No se pudo conectar con Google Drive.', { type: 'error', duration: 4500 });
        }
    }

    async function handleDriveUpload() {
        try {
            await drive.uploadState(state);
            refreshDriveUI();
            showToast('Datos sincronizados en Google Drive.', { type: 'success' });
        } catch (err) {
            refreshDriveUI();
            showToast(err.message || 'Error al subir a Google Drive.', { type: 'warning', duration: 4000 });
        }
    }

    async function handleDriveDownload(skipConfirm = false) {
        if (!skipConfirm) {
            const confirmed = await showConfirm({
                title: 'Restaurar desde Google Drive',
                message: 'Esto reemplazará tus datos locales con el respaldo guardado en tu Google Drive.',
                confirmText: 'Descargar'
            });
            if (!confirmed) return;
        }

        try {
            const cloudData = await drive.downloadState();
            state = { ...Finanzas.storage.createInitialState(), ...cloudData };
            updateThemeUI(state.isDark);
            saveData(state);
            render();
            refreshDriveUI();
            showToast('Datos restaurados desde Google Drive.', { type: 'success' });
        } catch (err) {
            showToast(err.message || 'Error al descargar de Google Drive.', { type: 'error', duration: 4000 });
        }
    }

    async function handleDriveDisconnect() {
        const confirmed = await showConfirm({
            title: 'Desconectar Google Drive',
            message: 'Tus datos locales y el respaldo en Drive se conservarán, pero dejarán de sincronizarse.',
            confirmText: 'Desconectar',
            danger: true
        });
        if (!confirmed) return;
        drive.disconnect();
        refreshDriveUI();
        showToast('Cuenta de Google Drive desconectada.', { type: 'info' });
    }

    // --- NAVEGACIÓN Y TEMA ---
    function changeMonth(offset) {
        currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + offset, 1);
        syncDefaultTransactionDate();
        render();
    }

    function goToCurrentMonth() {
        currentDate = new Date();
        syncDefaultTransactionDate();
        render();
    }

    function toggleTheme() {
        state.isDark = !state.isDark;
        updateThemeUI(state.isDark);
        saveData(state);
    }

    // --- CONFIGURACIÓN Y DISTRIBUCIÓN ADAPTATIVA ---
    function updateTotalP() {
        const sum = ['pNeeds', 'pWants', 'pSavings'].reduce(
            (acc, k) => acc + (parseFloat(document.getElementById(`conf-${k}`).value) || 0),
            0
        );
        const lbl = document.getElementById('dist-total-lbl');
        lbl.innerText = `Distribución (${sum.toFixed(1)}%)`;
        lbl.className = Math.abs(sum - 100) < 0.1
            ? 'text-emerald-500 font-bold'
            : 'text-rose-500 font-bold';
    }

    function updateFromPercent(key) {
        document.getElementById('conf-auto-dist').checked = false;
        const inc = parseClean(document.getElementById('conf-income').value);
        const p = parseFloat(document.getElementById(`conf-p${key}`).value) || 0;
        const m = Math.round(inc * (p / 100));
        document.getElementById(`conf-m${key}`).value = formatCOP(m);
        updateTotalP();
    }

    function updateFromMoney(key, el) {
        document.getElementById('conf-auto-dist').checked = false;
        formatInput(el);
        const m = parseClean(el.value);
        const inc = parseClean(document.getElementById('conf-income').value);
        if (inc > 0) {
            const p = ((m / inc) * 100).toFixed(2);
            document.getElementById(`conf-p${key}`).value = parseFloat(p);
        }
        updateTotalP();
    }

    function handleConfigIncome(el) {
        formatInput(el);
        const inc = parseClean(el.value);
        ['Needs', 'Wants', 'Savings'].forEach(k => {
            const p = parseFloat(document.getElementById(`conf-p${k}`).value) || 0;
            const m = Math.round(inc * (p / 100));
            document.getElementById(`conf-m${k}`).value = formatCOP(m);
        });
        updateTotalP();
    }

    function applyAdaptiveDistToInputs() {
        const inc = parseClean(document.getElementById('conf-income').value);
        const adaptive = computeAdaptiveDistribution(state, currentDate);
        const map = { Needs: adaptive.pNeeds, Wants: adaptive.pWants, Savings: adaptive.pSavings };

        ['Needs', 'Wants', 'Savings'].forEach(k => {
            const p = map[k];
            document.getElementById(`conf-p${k}`).value = p;
            document.getElementById(`conf-m${k}`).value = inc > 0 ? formatCOP(Math.round(inc * (p / 100))) : '0';
        });
        document.getElementById('conf-auto-dist').checked = true;
        updateTotalP();
        showToast(
            adaptive.isFromUsage
                ? `Distribución ajustada a tu uso real (${adaptive.pNeeds}/${adaptive.pWants}/${adaptive.pSavings}).`
                : 'Sin historial suficiente aún: usando base inicial 50/30/20.',
            { type: 'info', duration: 2800 }
        );
    }

    function autoFill(targetP) {
        document.getElementById('conf-auto-dist').checked = false;
        const keys = ['pNeeds', 'pWants', 'pSavings'];
        const sumOthers = keys.reduce((acc, k) => {
            if (k === targetP) return acc;
            return acc + (parseFloat(document.getElementById(`conf-${k}`).value) || 0);
        }, 0);

        const rem = 100 - sumOthers;
        if (rem >= 0) {
            document.getElementById(`conf-${targetP}`).value = parseFloat(rem.toFixed(2));
            updateFromPercent(targetP.substring(1));
        } else {
            showToast(`La suma de los otros (${sumOthers}%) ya supera el 100%.`, { type: 'warning' });
        }
    }

    function setConfigIncomeMode(mode) {
        configIncomeMode = mode === 'fixed' ? 'fixed' : 'variable';
        const isFixed = configIncomeMode === 'fixed';

        document.getElementById('conf-fixed-income-wrap').classList.toggle('hidden', !isFixed);
        document.getElementById('conf-variable-hint').classList.toggle('hidden', isFixed);

        const btnVar = document.getElementById('btn-mode-variable');
        const btnFix = document.getElementById('btn-mode-fixed');
        btnVar.className = !isFixed
            ? 'flex-1 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white transition-colors'
            : 'flex-1 py-2 rounded-lg text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 transition-colors';
        btnFix.className = isFixed
            ? 'flex-1 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white transition-colors'
            : 'flex-1 py-2 rounded-lg text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 transition-colors';
    }

    function openConfig() {
        document.getElementById('modal-config').classList.remove('hidden');
        const budget = getMonthlyBudget(state, currentDate);
        const monthName = document.getElementById('current-month-display').innerText;

        document.getElementById('config-month-label').innerText = `(${monthName})`;
        document.getElementById('conf-income').value = formatCOP(budget.income).replace(/^[^\d]+/, '');
        document.getElementById('conf-tax-rate').value = state.taxRate ?? 4;
        document.getElementById('conf-auto-dist').checked = Boolean(budget.autoMode);
        const cur = state.currency || { code: 'COP', usdRate: 4200, eurRate: 4550 };
        document.getElementById('conf-currency').value = cur.code || 'COP';
        document.getElementById('conf-usd-rate').value = cur.usdRate || 4200;
        document.getElementById('conf-eur-rate').value = cur.eurRate || 4550;
        setConfigIncomeMode(budget.incomeMode || (budget.income > 0 ? 'fixed' : 'variable'));

        const copyBtn = document.getElementById('btn-copy-prev-budget');
        if (copyBtn) {
            copyBtn.classList.toggle('hidden', !hasPreviousMonthBudget(state, currentDate));
        }

        ['Needs', 'Wants', 'Savings'].forEach(k => {
            document.getElementById(`conf-p${k}`).value = budget[`p${k}`] || 0;
            document.getElementById(`conf-m${k}`).value = formatCOP(budget[`m${k}`] || 0);
        });

        refreshDriveUI();
        if (Finanzas.extras) Finanzas.extras.updateCurrencyRateStatusUI(state);
        updateTotalP();
    }

    function closeConfig() {
        document.getElementById('modal-config').classList.add('hidden');
    }

    async function saveConfig() {
        const isFixed = configIncomeMode === 'fixed';
        const incRaw = document.getElementById('conf-income').value;
        const inc = isFixed ? parseClean(incRaw) : 0;
        if (isFixed && inc <= 0 && incRaw !== '' && incRaw !== '0') {
            showToast('Ingresa un monto mensual válido.', { type: 'error' });
            return;
        }

        const key = getMonthKey(currentDate);
        if (!state.monthlyBudgets) state.monthlyBudgets = {};

        state.monthlyBudgets[key] = {
            income: inc,
            incomeMode: configIncomeMode,
            mNeeds: parseClean(document.getElementById('conf-mNeeds').value),
            mWants: parseClean(document.getElementById('conf-mWants').value),
            mSavings: parseClean(document.getElementById('conf-mSavings').value),
            pNeeds: parseFloat(document.getElementById('conf-pNeeds').value) || 0,
            pWants: parseFloat(document.getElementById('conf-pWants').value) || 0,
            pSavings: parseFloat(document.getElementById('conf-pSavings').value) || 0,
            autoMode: document.getElementById('conf-auto-dist').checked
        };

        const rawTax = parseFloat(document.getElementById('conf-tax-rate').value);
        state.taxRate = Number.isNaN(rawTax) ? 0 : Math.max(0, rawTax);

        const oldCode = (state.currency && state.currency.code) || 'COP';
        const newCode = document.getElementById('conf-currency').value || 'COP';
        state.currency = {
            ...(state.currency || {}),
            code: newCode,
            usdRate: parseFloat(document.getElementById('conf-usd-rate').value) || 4200,
            eurRate: parseFloat(document.getElementById('conf-eur-rate').value) || 4550
        };

        if (oldCode !== newCode && Finanzas.extras) {
            const wantConvert = await showConfirm({
                title: `Convertir montos a ${newCode}`,
                message: `Cambiaste la moneda de ${oldCode} a ${newCode}. ¿Deseas convertir automáticamente todos tus saldos, movimientos y deudas a la tasa actual?`,
                confirmText: `Sí, convertir a ${newCode}`
            });
            if (wantConvert) {
                Finanzas.extras.convertEntireStateCurrency(state, oldCode, newCode);
            }
        }

        setActiveCurrency(state.currency.code);
        document.getElementById('trans-currency').value = state.currency.code;
        updateTaxLabel(state.taxRate);

        saveAndRender();
        closeConfig();
        showToast('Configuración guardada.', { type: 'success' });
    }

    function handleCopyPreviousBudget(fromModal = false) {
        if (!copyPreviousMonthBudget(state, currentDate)) {
            showToast('No hay presupuesto en el mes anterior para copiar.', { type: 'warning' });
            return;
        }
        saveAndRender();
        if (fromModal) openConfig();
        showToast('Presupuesto copiado del mes anterior.', { type: 'success' });
    }

    // --- TRANSACCIONES (CREAR, EDITAR, ELIMINAR CON DESHACER, RECIBOS) ---
    function updateNewReceiptLabel() {
        const lbl = document.getElementById('trans-receipt-label');
        if (!lbl) return;
        lbl.innerText = pendingReceiptDataUrl ? '✅ Recibo' : '📷 Recibo';
    }

    function addTransaction() {
        const nameInput = document.getElementById('trans-name');
        const amountInput = document.getElementById('trans-amount');
        const catSelect = document.getElementById('trans-cat');
        const subcatSelect = document.getElementById('trans-subcat');
        const paymentSelect = document.getElementById('trans-payment');
        const noteInput = document.getElementById('trans-note');
        const taxCheckbox = document.getElementById('trans-tax');
        const dateInput = document.getElementById('trans-date');

        const name = nameInput.value.trim();
        const rawInputAmount = parseClean(amountInput.value);
        const inputCurrency = document.getElementById('trans-currency').value || (state.currency?.code || 'COP');
        const mainCurrency = state.currency?.code || 'COP';
        const baseAmount = Finanzas.extras
            ? Finanzas.extras.convertToMainCurrency(rawInputAmount, inputCurrency, state)
            : rawInputAmount;
        const cat = catSelect.value;
        const subcategory = subcatSelect.value || 'Otros';
        const paymentMethod = paymentSelect.value || 'Efectivo';
        let note = noteInput.value.trim();
        const hasTax = taxCheckbox.checked;
        const splitCount = cat === 'extra' ? 1 : (parseInt(document.getElementById('trans-split-count').value, 10) || 1);
        const splitWith = document.getElementById('trans-split-with').value.trim();

        if (!name || baseAmount <= 0) {
            showToast('Escribe un concepto y un monto mayor a 0.', { type: 'warning' });
            return;
        }

        if (inputCurrency !== mainCurrency) {
            const convNote = `Original: ${rawInputAmount} ${inputCurrency}`;
            note = note ? `${note} · ${convNote}` : convNote;
        }

        if (!state.concepts.includes(name)) state.concepts.push(name);

        let taxValue = 0;
        let finalAmount = baseAmount;
        const appliedRate = state.taxRate ?? 4;

        if (cat !== 'extra' && hasTax) {
            taxValue = Math.round(baseAmount * (appliedRate / 1000));
            finalAmount += taxValue;
        }

        // Si se divide la cuenta entre varias personas, solo carga tu parte y el resto va a "Lo que me deben"
        if (splitCount > 1) {
            const myShare = Math.round(finalAmount / splitCount);
            const owedAmount = Math.max(0, finalAmount - myShare);
            const splitNote = `Dividido ÷${splitCount} (Total: $${formatCOP(finalAmount)})`;
            note = note ? `${note} · ${splitNote}` : splitNote;
            if (!state.debts) state.debts = [];
            state.debts.unshift({
                id: Date.now() + 1,
                type: 'owed',
                name: `${name}${splitWith ? ` (${splitWith})` : ` (÷${splitCount})`}`,
                total: owedAmount,
                paid: 0,
                interestRate: 0,
                dueDate: ''
            });
            finalAmount = myShare;
        }

        const transDate = parseDateInputValue(dateInput.value);

        state.transactions.unshift({
            id: Date.now(),
            date: transDate.toISOString(),
            name,
            amount: finalAmount,
            baseAmount: splitCount > 1 ? finalAmount : baseAmount,
            category: cat,
            subcategory,
            paymentMethod,
            note,
            receipt: pendingReceiptDataUrl || '',
            tax: taxValue,
            taxRate: taxValue > 0 ? appliedRate : 0
        });

        nameInput.value = '';
        amountInput.value = '';
        noteInput.value = '';
        taxCheckbox.checked = false;
        document.getElementById('trans-split-count').value = '1';
        document.getElementById('trans-split-with').value = '';
        document.getElementById('trans-split-with').classList.add('hidden');
        document.getElementById('trans-currency').value = mainCurrency;
        pendingReceiptDataUrl = '';
        document.getElementById('trans-receipt-input').value = '';
        updateNewReceiptLabel();
        syncDefaultTransactionDate();
        saveAndRender();
        showToast(
            splitCount > 1
                ? `"${name}" dividido ÷${splitCount}: tu parte registrada y el resto en Deudas (Me deben).`
                : `Movimiento "${name}" agregado.`,
            { type: 'success', duration: 3000 }
        );
    }

    function openEditModal(id) {
        const tx = state.transactions.find(t => t.id === id);
        if (!tx) return;

        editingTransId = id;
        editReceiptDataUrl = tx.receipt || '';
        const baseVal = tx.baseAmount ?? (tx.amount - (tx.tax || 0));

        document.getElementById('edit-trans-name').value = tx.name;
        document.getElementById('edit-trans-cat').value = tx.category;
        document.getElementById('edit-trans-subcat').value = tx.subcategory || 'Otros';
        document.getElementById('edit-trans-payment').value = tx.paymentMethod || 'Efectivo';
        document.getElementById('edit-trans-note').value = tx.note || '';
        document.getElementById('edit-trans-amount').value = formatCOP(baseVal);
        document.getElementById('edit-trans-date').value = toDateInputValue(new Date(tx.date));
        document.getElementById('edit-trans-tax').checked = Boolean(tx.tax && tx.tax > 0);
        document.getElementById('edit-receipt-status').innerText = editReceiptDataUrl ? '✅ Recibo adjunto' : 'Sin foto de recibo';
        document.getElementById('btn-clear-edit-receipt').classList.toggle('hidden', !editReceiptDataUrl);

        document.getElementById('modal-edit-trans').classList.remove('hidden');
    }

    function closeEditModal() {
        editingTransId = null;
        editReceiptDataUrl = '';
        document.getElementById('modal-edit-trans').classList.add('hidden');
    }

    function saveEditedTransaction() {
        const idx = state.transactions.findIndex(t => t.id === editingTransId);
        if (idx === -1) return;

        const name = document.getElementById('edit-trans-name').value.trim();
        const cat = document.getElementById('edit-trans-cat').value;
        const subcategory = document.getElementById('edit-trans-subcat').value || 'Otros';
        const paymentMethod = document.getElementById('edit-trans-payment').value || 'Efectivo';
        const note = document.getElementById('edit-trans-note').value.trim();
        const baseAmount = parseClean(document.getElementById('edit-trans-amount').value);
        const dateStr = document.getElementById('edit-trans-date').value;
        const hasTax = document.getElementById('edit-trans-tax').checked;

        if (!name || baseAmount <= 0) {
            showToast('Concepto o monto inválido.', { type: 'warning' });
            return;
        }

        const existing = state.transactions[idx];
        const appliedRate = existing.taxRate || (state.taxRate ?? 4);
        let taxValue = 0;
        let finalAmount = baseAmount;

        if (cat !== 'extra' && hasTax) {
            taxValue = Math.round(baseAmount * (appliedRate / 1000));
            finalAmount += taxValue;
        }

        state.transactions[idx] = {
            ...existing,
            name,
            category: cat,
            subcategory,
            paymentMethod,
            note,
            receipt: editReceiptDataUrl || '',
            baseAmount,
            amount: finalAmount,
            tax: taxValue,
            taxRate: taxValue > 0 ? appliedRate : 0,
            date: parseDateInputValue(dateStr).toISOString()
        };

        if (!state.concepts.includes(name)) state.concepts.push(name);

        saveAndRender();
        closeEditModal();
        showToast('Movimiento actualizado.', { type: 'success' });
    }

    function deleteTransaction(id) {
        const idx = state.transactions.findIndex(t => t.id === id);
        if (idx === -1) return;

        const removed = state.transactions[idx];
        state.transactions.splice(idx, 1);
        saveAndRender();

        showToast(`"${removed.name}" eliminado.`, {
            type: 'info',
            actionLabel: 'Deshacer',
            duration: 5000,
            onAction: () => {
                state.transactions.splice(idx, 0, removed);
                saveAndRender();
                showToast('Movimiento restaurado.', { type: 'success', duration: 2000 });
            }
        });
    }

    function openReceiptPreview(id) {
        const tx = state.transactions.find(t => t.id === id);
        if (!tx || !tx.receipt) return;
        document.getElementById('receipt-preview-title').innerText = `${tx.name} — $ ${formatCOP(tx.amount)}`;
        document.getElementById('receipt-preview-img').src = tx.receipt;
        document.getElementById('modal-receipt').classList.remove('hidden');
    }

    function closeReceiptPreview() {
        document.getElementById('modal-receipt').classList.add('hidden');
    }

    // --- GASTOS RÁPIDOS (1 TOQUE) ---
    function runQuickExpense(id) {
        const q = (state.quickExpenses || []).find(item => item.id === id);
        if (!q) return;

        const now = new Date();
        const isCurrentMonth =
            now.getMonth() === currentDate.getMonth() && now.getFullYear() === currentDate.getFullYear();
        const txDate = isCurrentMonth ? now : new Date(currentDate.getFullYear(), currentDate.getMonth(), 1, 12, 0, 0);

        const newTx = {
            id: Date.now(),
            date: txDate.toISOString(),
            name: q.name,
            baseAmount: q.amount,
            amount: q.amount,
            category: q.category || 'wants',
            subcategory: q.subcategory || 'Otros',
            paymentMethod: q.paymentMethod || 'Efectivo',
            note: 'Gasto rápido',
            receipt: '',
            tax: 0,
            taxRate: 0
        };

        state.transactions.unshift(newTx);
        if (!state.concepts.includes(q.name)) state.concepts.push(q.name);
        saveAndRender();

        showToast(`⚡ ${q.name} ($ ${formatCOP(q.amount)}) registrado.`, {
            type: 'success',
            actionLabel: 'Deshacer',
            duration: 4500,
            onAction: () => {
                state.transactions = state.transactions.filter(t => t.id !== newTx.id);
                saveAndRender();
            }
        });
    }

    function openQuickModal() {
        editingQuickId = null;
        document.getElementById('btn-add-quick').innerText = '+ Agregar botón rápido';
        document.getElementById('modal-quick').classList.remove('hidden');
    }

    function closeQuickModal() {
        editingQuickId = null;
        document.getElementById('quick-name').value = '';
        document.getElementById('quick-amount').value = '';
        document.getElementById('btn-add-quick').innerText = '+ Agregar botón rápido';
        document.getElementById('modal-quick').classList.add('hidden');
    }

    function startEditQuickPreset(id) {
        const q = (state.quickExpenses || []).find(item => item.id === id);
        if (!q) return;
        editingQuickId = id;
        document.getElementById('quick-name').value = q.name;
        document.getElementById('quick-amount').value = formatCOP(q.amount);
        document.getElementById('quick-cat').value = q.category || 'wants';
        document.getElementById('quick-subcat').value = q.subcategory || 'Otros';
        document.getElementById('quick-payment').value = q.paymentMethod || 'Efectivo';
        document.getElementById('btn-add-quick').innerText = '💾 Guardar cambios del botón';
        document.getElementById('quick-name').focus();
    }

    function addQuickExpensePreset() {
        const name = document.getElementById('quick-name').value.trim();
        const amount = parseClean(document.getElementById('quick-amount').value);
        const category = document.getElementById('quick-cat').value;
        const subcategory = document.getElementById('quick-subcat').value;
        const paymentMethod = document.getElementById('quick-payment').value;

        if (!name || amount <= 0) {
            showToast('Completa el nombre y el monto del botón rápido.', { type: 'warning' });
            return;
        }

        if (!state.quickExpenses) state.quickExpenses = [];
        if (editingQuickId) {
            const idx = state.quickExpenses.findIndex(q => q.id === editingQuickId);
            if (idx !== -1) {
                state.quickExpenses[idx] = { id: editingQuickId, name, amount, category, subcategory, paymentMethod };
            }
            editingQuickId = null;
            document.getElementById('btn-add-quick').innerText = '+ Agregar botón rápido';
            showToast('Botón rápido actualizado.', { type: 'success' });
        } else {
            state.quickExpenses.push({ id: Date.now(), name, amount, category, subcategory, paymentMethod });
            showToast('Botón rápido creado.', { type: 'success' });
        }

        document.getElementById('quick-name').value = '';
        document.getElementById('quick-amount').value = '';
        saveAndRender();
    }

    function updateQuickPresetPrice(id, newAmount) {
        if (newAmount <= 0) return;
        const q = (state.quickExpenses || []).find(item => item.id === id);
        if (!q || q.amount === newAmount) return;
        q.amount = newAmount;
        saveAndRender();
        showToast(`Precio de "${q.name}" actualizado a $ ${formatCOP(newAmount)}.`, { type: 'success', duration: 2000 });
    }

    function removeQuickExpensePreset(id) {
        state.quickExpenses = (state.quickExpenses || []).filter(q => q.id !== id);
        saveAndRender();
    }

    // --- INFORME MENSUAL & AYUDA / IDEAL FINANCIERO ---
    function openReportModal() {
        renderMonthlyReport(state, currentDate);
        document.getElementById('modal-report').classList.remove('hidden');
    }

    function closeReportModal() {
        document.getElementById('modal-report').classList.add('hidden');
    }

    function setHelpTab(tab) {
        const isIdeal = tab === 'ideal';
        document.getElementById('panel-help-ideal').classList.toggle('hidden', !isIdeal);
        document.getElementById('panel-help-guide').classList.toggle('hidden', isIdeal);

        const tabIdeal = document.getElementById('tab-help-ideal');
        const tabGuide = document.getElementById('tab-help-guide');
        tabIdeal.className = isIdeal
            ? 'flex-1 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white transition-colors'
            : 'flex-1 py-2 rounded-lg text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 transition-colors';
        tabGuide.className = !isIdeal
            ? 'flex-1 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white transition-colors'
            : 'flex-1 py-2 rounded-lg text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 transition-colors';
    }

    function openHelpModal(defaultTab = 'ideal') {
        renderFinancialIdeal(state, currentDate);
        setHelpTab(defaultTab);
        document.getElementById('modal-help').classList.remove('hidden');
    }

    function closeHelpModal() {
        document.getElementById('modal-help').classList.add('hidden');
    }

    // --- CONCEPTOS ---
    function openConcepts() {
        document.getElementById('modal-concepts').classList.remove('hidden');
    }

    function closeConcepts() {
        document.getElementById('modal-concepts').classList.add('hidden');
    }

    function addConcept() {
        const input = document.getElementById('new-concept-input');
        const value = input.value.trim();
        if (!value) return;
        if (!state.concepts.includes(value)) {
            state.concepts.push(value);
            saveAndRender();
            showToast('Concepto agregado.', { type: 'success', duration: 2000 });
        }
        input.value = '';
    }

    function removeConcept(index) {
        state.concepts.splice(index, 1);
        saveAndRender();
    }

    // --- GASTOS RECURRENTES ---
    function openRecurring() {
        document.getElementById('modal-recurring').classList.remove('hidden');
    }

    function closeRecurring() {
        document.getElementById('modal-recurring').classList.add('hidden');
    }

    function addRecurring() {
        const nameEl = document.getElementById('rec-name');
        const amountEl = document.getElementById('rec-amount');
        const catEl = document.getElementById('rec-cat');
        const taxEl = document.getElementById('rec-tax');

        const name = nameEl.value.trim();
        const amount = parseClean(amountEl.value);
        const category = catEl.value;
        const hasTax = taxEl.checked;

        if (!name || amount <= 0) {
            showToast('Completa el nombre y el monto del gasto recurrente.', { type: 'warning' });
            return;
        }

        if (!state.recurring) state.recurring = [];
        state.recurring.push({ id: Date.now(), name, amount, category, hasTax });
        if (!state.concepts.includes(name)) state.concepts.push(name);

        nameEl.value = '';
        amountEl.value = '';
        taxEl.checked = false;
        saveAndRender();
        showToast('Gasto recurrente guardado.', { type: 'success' });
    }

    function removeRecurring(id) {
        state.recurring = (state.recurring || []).filter(r => r.id !== id);
        saveAndRender();
    }

    function applyRecurringToCurrentMonth() {
        const list = state.recurring || [];
        if (list.length === 0) return;

        const existingMonthTrans = getMonthTransactions(state, currentDate);
        const appliedRate = state.taxRate ?? 4;
        const targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1, 12, 0, 0);
        let addedCount = 0;

        list.forEach((r, idx) => {
            const alreadyExists = existingMonthTrans.some(
                t => t.recurringId === r.id || (t.name.toLowerCase() === r.name.toLowerCase() && t.category === r.category)
            );
            if (alreadyExists) return;

            let taxValue = 0;
            let finalAmount = r.amount;
            if (r.category !== 'extra' && r.hasTax) {
                taxValue = Math.round(r.amount * (appliedRate / 1000));
                finalAmount += taxValue;
            }

            state.transactions.unshift({
                id: Date.now() + idx,
                recurringId: r.id,
                date: targetDate.toISOString(),
                name: r.name,
                baseAmount: r.amount,
                amount: finalAmount,
                category: r.category,
                subcategory: 'Servicios',
                paymentMethod: 'Débito',
                note: 'Gasto recurrente',
                receipt: '',
                tax: taxValue,
                taxRate: taxValue > 0 ? appliedRate : 0
            });
            addedCount++;
        });

        if (addedCount > 0) {
            saveAndRender();
            closeRecurring();
            showToast(`Se cargaron ${addedCount} gasto(s) recurrente(s) al mes.`, { type: 'success' });
        } else {
            showToast('Todos tus gastos recurrentes ya están en este mes.', { type: 'info' });
        }
    }

    // --- LIMPIEZA Y RESPALDO ---
    async function clearMonthTransactions() {
        const currentKey = getMonthKey(currentDate);
        const monthName = document.getElementById('current-month-display').innerText;

        const confirmed = await showConfirm({
            title: 'Limpiar movimientos',
            message: `¿Seguro que deseas eliminar los movimientos de ${monthName}? El ingreso base se mantendrá.`,
            confirmText: 'Limpiar',
            danger: true
        });
        if (!confirmed) return;

        state.transactions = state.transactions.filter(t => getMonthKey(new Date(t.date)) !== currentKey);
        saveAndRender();
        showToast(`Movimientos de ${monthName} limpiados.`, { type: 'info' });
    }

    async function resetMonth() {
        const currentKey = getMonthKey(currentDate);
        const monthName = document.getElementById('current-month-display').innerText;

        const confirmed = await showConfirm({
            title: 'Reiniciar mes',
            message: `¿Borrar el presupuesto y todos los movimientos de ${monthName}?`,
            confirmText: 'Reiniciar mes',
            danger: true
        });
        if (!confirmed) return;

        state.transactions = state.transactions.filter(t => getMonthKey(new Date(t.date)) !== currentKey);
        if (state.monthlyBudgets && state.monthlyBudgets[currentKey]) {
            delete state.monthlyBudgets[currentKey];
        }
        saveAndRender();
        closeConfig();
        showToast(`${monthName} reiniciado.`, { type: 'info' });
        if (getMonthlyBudget(state, currentDate).income === 0) openConfig();
    }

    async function resetAll() {
        const confirmed = await showConfirm({
            title: 'Reiniciar de fábrica',
            message: 'Esta acción eliminará TODOS tus meses, movimientos, conceptos y recurrentes de forma permanente.',
            confirmText: 'Borrar todo',
            danger: true
        });
        if (!confirmed) return;
        clearAllData();
        location.reload();
    }

    // --- CIERRE DE MODALES (ESC Y BACKDROP) ---
    function closeAllModals() {
        closeConfig();
        closeConcepts();
        closeRecurring();
        closeEditModal();
        closeDriveModal();
        closeQuickModal();
        closeReportModal();
        closeHelpModal();
        closeReceiptPreview();
        const ig = document.getElementById('modal-install-guide');
        if (ig) ig.classList.add('hidden');
        if (Finanzas.wealth) Finanzas.wealth.closeWealthModals();
        if (Finanzas.extras) Finanzas.extras.closeExtraModals();
        if (Finanzas.importer) Finanzas.importer.closeImportModal();
    }

    function setMobileTab(tabName) {
        document.querySelectorAll('.mobile-tab-panel[data-mobile-tab]').forEach(panel => {
            panel.classList.toggle('mobile-tab-active', panel.dataset.mobileTab === tabName);
        });
        document.querySelectorAll('#mobile-bottom-nav button[data-nav-tab]').forEach(btn => {
            const isActive = btn.dataset.navTab === tabName;
            btn.classList.toggle('text-indigo-600', isActive);
            btn.classList.toggle('dark:text-indigo-400', isActive);
            btn.classList.toggle('font-bold', isActive);
            btn.classList.toggle('text-gray-400', !isActive);
            btn.classList.toggle('dark:text-slate-500', !isActive);
            btn.classList.toggle('font-semibold', !isActive);
        });
        const fab = document.getElementById('btn-fab-add');
        if (fab) fab.classList.toggle('hidden', tabName === 'moves');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // --- EVENTOS ---
    function bindEvents() {
        // Botón flotante móvil (+)
        const fabBtn = document.getElementById('btn-fab-add');
        if (fabBtn) {
            fabBtn.addEventListener('click', () => {
                setMobileTab('moves');
                setTimeout(() => {
                    const nameEl = document.getElementById('trans-name');
                    if (nameEl) nameEl.focus();
                }, 120);
            });
        }
        // Barra de pestañas inferior (móvil / tablet) y accesos rápidos
        const bottomNav = document.getElementById('mobile-bottom-nav');
        if (bottomNav) {
            bottomNav.addEventListener('click', (e) => {
                const btn = e.target.closest('button[data-nav-tab]');
                if (btn) setMobileTab(btn.dataset.navTab);
            });
        }
        document.querySelectorAll('[data-goto-tab]').forEach(btn => {
            btn.addEventListener('click', () => setMobileTab(btn.dataset.gotoTab));
        });
        document.getElementById('btn-theme').addEventListener('click', toggleTheme);
        document.getElementById('btn-drive').addEventListener('click', openDriveModal);
        document.getElementById('btn-help').addEventListener('click', () => openHelpModal('ideal'));
        document.getElementById('btn-config').addEventListener('click', openConfig);
        document.getElementById('btn-prev-month').addEventListener('click', () => changeMonth(-1));
        document.getElementById('btn-next-month').addEventListener('click', () => changeMonth(1));
        document.getElementById('btn-today').addEventListener('click', goToCurrentMonth);
        document.getElementById('btn-report').addEventListener('click', openReportModal);
        document.getElementById('btn-pdf').addEventListener('click', () => generatePDF(state, currentDate));
        document.getElementById('btn-csv').addEventListener('click', () => exportCSV(state, currentDate));
        document.getElementById('btn-banner-copy-budget').addEventListener('click', () => handleCopyPreviousBudget(false));

        // Gastos rápidos (delegación en la barra superior)
        document.getElementById('quick-expenses-bar').addEventListener('click', (e) => {
            if (e.target.closest('#btn-open-quick-inline')) {
                openQuickModal();
                return;
            }
            const btn = e.target.closest('button[data-quick-run]');
            if (btn) runQuickExpense(Number(btn.dataset.quickRun));
        });

        // Modal gastos rápidos
        document.getElementById('btn-close-quick').addEventListener('click', closeQuickModal);
        document.getElementById('btn-add-quick').addEventListener('click', addQuickExpensePreset);
        document.getElementById('quick-amount').addEventListener('input', (e) => formatInput(e.target));
        const quickListUi = document.getElementById('quick-list-ui');
        quickListUi.addEventListener('click', (e) => {
            const editBtn = e.target.closest('button[data-edit-quick]');
            if (editBtn) { startEditQuickPreset(Number(editBtn.dataset.editQuick)); return; }
            const btn = e.target.closest('button[data-remove-quick]');
            if (btn) removeQuickExpensePreset(Number(btn.dataset.removeQuick));
        });
        quickListUi.addEventListener('input', (e) => {
            if (e.target.dataset.quickPrice) formatInput(e.target);
        });
        quickListUi.addEventListener('change', (e) => {
            if (e.target.dataset.quickPrice) {
                updateQuickPresetPrice(Number(e.target.dataset.quickPrice), parseClean(e.target.value));
            }
        });

        // Formulario principal
        document.getElementById('btn-concepts').addEventListener('click', openConcepts);
        document.getElementById('btn-recurring').addEventListener('click', openRecurring);
        document.getElementById('btn-add-trans').addEventListener('click', addTransaction);
        document.getElementById('trans-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('trans-cat').addEventListener('change', (e) => {
            const isIncome = e.target.value === 'extra';
            document.getElementById('trans-tax-wrap').classList.toggle('hidden', isIncome);
            document.getElementById('trans-split-wrap').classList.toggle('hidden', isIncome);
            if (isIncome) {
                document.getElementById('trans-tax').checked = false;
                document.getElementById('trans-split-count').value = '1';
                document.getElementById('trans-subcat').value = 'Ingreso / Ventas';
            }
        });
        document.getElementById('trans-split-count').addEventListener('change', (e) => {
            document.getElementById('trans-split-with').classList.toggle('hidden', Number(e.target.value) <= 1);
        });
        document.getElementById('trans-receipt-input').addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            try {
                pendingReceiptDataUrl = await compressReceiptImage(file);
                updateNewReceiptLabel();
                showToast('Foto de recibo adjuntada.', { type: 'success', duration: 2000 });
            } catch (err) {
                showToast(err.message, { type: 'error' });
            }
        });

        ['trans-name', 'trans-amount', 'trans-note'].forEach(id => {
            document.getElementById(id).addEventListener('keydown', (e) => {
                if (e.key === 'Enter') addTransaction();
            });
        });

        // Buscador del historial
        document.getElementById('history-search').addEventListener('input', (e) => {
            searchQuery = e.target.value;
            render();
        });

        // Filtros (delegación)
        document.getElementById('filters-container').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-cat]');
            if (!btn) return;
            currentFilter = btn.dataset.cat;
            render();
        });

        // Historial (delegación para ver recibo, editar y eliminar)
        document.getElementById('history-list').addEventListener('click', (e) => {
            const receiptBtn = e.target.closest('button[data-view-receipt]');
            if (receiptBtn) {
                openReceiptPreview(Number(receiptBtn.dataset.viewReceipt));
                return;
            }
            const editBtn = e.target.closest('button[data-edit-trans]');
            if (editBtn) {
                openEditModal(Number(editBtn.dataset.editTrans));
                return;
            }
            const delBtn = e.target.closest('button[data-delete-trans]');
            if (delBtn) {
                deleteTransaction(Number(delBtn.dataset.deleteTrans));
            }
        });

        // Modal Ver Recibo
        document.getElementById('btn-close-receipt').addEventListener('click', closeReceiptPreview);

        // Modal Editar Movimiento
        document.getElementById('btn-close-edit').addEventListener('click', closeEditModal);
        document.getElementById('btn-save-edit').addEventListener('click', saveEditedTransaction);
        document.getElementById('edit-trans-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('edit-trans-receipt-input').addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            try {
                editReceiptDataUrl = await compressReceiptImage(file);
                document.getElementById('edit-receipt-status').innerText = '✅ Recibo adjunto';
                document.getElementById('btn-clear-edit-receipt').classList.remove('hidden');
            } catch (err) {
                showToast(err.message, { type: 'error' });
            }
        });
        document.getElementById('btn-clear-edit-receipt').addEventListener('click', () => {
            editReceiptDataUrl = '';
            document.getElementById('edit-trans-receipt-input').value = '';
            document.getElementById('edit-receipt-status').innerText = 'Sin foto de recibo';
            document.getElementById('btn-clear-edit-receipt').classList.add('hidden');
        });

        // Modal Informe Mensual
        document.getElementById('btn-close-report').addEventListener('click', closeReportModal);

        // Modal Ayuda e Ideal Financiero
        document.getElementById('btn-close-help').addEventListener('click', closeHelpModal);
        document.getElementById('tab-help-ideal').addEventListener('click', () => setHelpTab('ideal'));
        document.getElementById('tab-help-guide').addEventListener('click', () => setHelpTab('guide'));

        // Modal Configuración
        document.getElementById('btn-close-config').addEventListener('click', closeConfig);
        document.getElementById('btn-mode-variable').addEventListener('click', () => setConfigIncomeMode('variable'));
        document.getElementById('btn-mode-fixed').addEventListener('click', () => setConfigIncomeMode('fixed'));
        document.getElementById('btn-refresh-rates').addEventListener('click', async () => {
            if (!Finanzas.extras) return;
            const ok = await Finanzas.extras.fetchLiveExchangeRates(state, false);
            if (ok) saveData(state, true);
        });
        document.getElementById('conf-income').addEventListener('input', (e) => handleConfigIncome(e.target));
        document.getElementById('conf-tax-rate').addEventListener('input', (e) => {
            if (parseFloat(e.target.value) < 0) e.target.value = 0;
        });
        document.getElementById('conf-auto-dist').addEventListener('change', (e) => {
            if (e.target.checked) applyAdaptiveDistToInputs();
        });
        document.getElementById('btn-recalc-auto').addEventListener('click', applyAdaptiveDistToInputs);
        document.getElementById('btn-open-drive-from-config').addEventListener('click', () => {
            closeConfig();
            openDriveModal();
        });
        document.getElementById('btn-copy-prev-budget').addEventListener('click', () => handleCopyPreviousBudget(true));
        document.getElementById('btn-save-config').addEventListener('click', saveConfig);
        document.getElementById('btn-export').addEventListener('click', () => {
            exportBackup(state);
            showToast('Backup descargado.', { type: 'success' });
        });
        document.getElementById('input-import').addEventListener('change', (e) => {
            parseBackupFile(
                e.target.files[0],
                (importedState) => {
                    state = importedState;
                    updateThemeUI(state.isDark);
                    saveAndRender();
                    showToast('Datos restaurados correctamente.', { type: 'success' });
                    closeConfig();
                },
                () => showToast('Error al leer el archivo de respaldo.', { type: 'error' })
            );
            e.target.value = '';
        });
        document.getElementById('btn-clear-month').addEventListener('click', clearMonthTransactions);
        document.getElementById('btn-reset-month').addEventListener('click', resetMonth);
        document.getElementById('btn-reset-all').addEventListener('click', resetAll);

        // Delegación para filas de distribución en Config
        const configRows = document.getElementById('config-rows');
        configRows.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-autofill]');
            if (btn) autoFill(btn.dataset.autofill);
        });
        configRows.addEventListener('input', (e) => {
            if (e.target.dataset.percentKey) {
                updateFromPercent(e.target.dataset.percentKey);
            } else if (e.target.dataset.moneyKey) {
                updateFromMoney(e.target.dataset.moneyKey, e.target);
            }
        });

        // Modal Conceptos
        document.getElementById('btn-close-concepts').addEventListener('click', closeConcepts);
        document.getElementById('btn-add-concept').addEventListener('click', addConcept);
        document.getElementById('new-concept-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') addConcept();
        });
        document.getElementById('concepts-list-ui').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-remove-concept]');
            if (btn) removeConcept(Number(btn.dataset.removeConcept));
        });

        // Modal Recurrentes
        document.getElementById('btn-close-recurring').addEventListener('click', closeRecurring);
        document.getElementById('btn-add-recurring').addEventListener('click', addRecurring);
        document.getElementById('btn-apply-recurring').addEventListener('click', applyRecurringToCurrentMonth);
        document.getElementById('rec-amount').addEventListener('input', (e) => formatInput(e.target));
        document.getElementById('recurring-list-ui').addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-remove-recurring]');
            if (btn) removeRecurring(Number(btn.dataset.removeRecurring));
        });

        // Modal Google Drive
        document.getElementById('btn-close-drive').addEventListener('click', closeDriveModal);
        document.getElementById('btn-drive-connect').addEventListener('click', handleDriveConnect);
        document.getElementById('btn-drive-upload').addEventListener('click', handleDriveUpload);
        document.getElementById('btn-drive-download').addEventListener('click', () => handleDriveDownload(false));
        document.getElementById('btn-drive-disconnect').addEventListener('click', handleDriveDisconnect);
        document.getElementById('drive-auto-sync').addEventListener('change', (e) => {
            drive.saveConfig({ autoSync: e.target.checked });
            refreshDriveUI();
        });

        // Modal Guía de Instalación
        const closeInstallGuide = () => {
            installModalDismissed = true;
            if (isIOSDevice()) localStorage.setItem('finanzas_ios_install_dismissed', '1');
            document.getElementById('modal-install-guide').classList.add('hidden');
        };
        document.getElementById('btn-close-install-guide').addEventListener('click', closeInstallGuide);
        document.getElementById('btn-ok-install-guide').addEventListener('click', closeInstallGuide);

        // Cerrar modales al hacer clic en el fondo oscuro
        [
            'modal-config',
            'modal-concepts',
            'modal-recurring',
            'modal-edit-trans',
            'modal-drive',
            'modal-quick',
            'modal-report',
            'modal-help',
            'modal-receipt',
            'modal-install-guide'
        ].forEach(id => {
            const modal = document.getElementById(id);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.classList.add('hidden');
            });
        });

        // Cerrar modales con Escape (nunca cierra el intro obligatorio)
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeAllModals();
        });

        // Sincronización automática silenciosa al volver la conexión
        window.addEventListener('online', () => {
            const cfg = drive.getSavedConfig();
            if (cfg.autoSync && cfg.pendingSync && drive.isConnected()) {
                drive.uploadState(state)
                    .then(() => {
                        refreshDriveUI();
                        showToast('Cambios sincronizados con Google Drive.', { type: 'success', duration: 2500 });
                    })
                    .catch(() => refreshDriveUI());
            }
        });
    }

    // --- INICIALIZACIÓN ---
    document.addEventListener('DOMContentLoaded', () => {
        registerServiceWorker();
        setupInstallExperience();

        state = loadData();
        if (state.taxRate === undefined) state.taxRate = 4;
        if (!Array.isArray(state.recurring)) state.recurring = [];
        if (!Array.isArray(state.quickExpenses)) {
            state.quickExpenses = DEFAULT_QUICK_EXPENSES.map(q => ({ ...q }));
        }
        if (!Array.isArray(state.debts)) state.debts = [];
        if (!Array.isArray(state.goals)) state.goals = [];
        if (!Array.isArray(state.transfers)) state.transfers = [];
        if (!state.walletAdjustments) state.walletAdjustments = {};
        if (!state.creditCard) state.creditCard = { limit: 0, cutDay: 15, payDay: 30 };
        if (!state.subLimits) state.subLimits = {};
        if (!state.currency) state.currency = { code: 'COP', usdRate: 4200, eurRate: 4550 };
        setActiveCurrency(state.currency.code);
        document.getElementById('trans-currency').value = state.currency.code;
        saveData(state, true);

        populateSelectOptions();
        updateThemeUI(state.isDark);
        refreshDriveUI();
        updateTaxLabel(state.taxRate);
        renderConfigRows();
        renderFilters();
        syncDefaultTransactionDate();
        bindEvents();
        if (Finanzas.wealth) {
            Finanzas.wealth.init({
                getState: () => state,
                getCurrentDate: () => currentDate,
                onStateChanged: saveAndRender
            });
        }
        if (Finanzas.extras) {
            Finanzas.extras.init({
                getState: () => state,
                getCurrentDate: () => currentDate,
                onStateChanged: saveAndRender
            });
            // Actualizar tasas de cambio automáticamente si han pasado > 12 horas
            const lastRateMs = state.currency.ratesDate ? new Date(state.currency.ratesDate).getTime() : 0;
            if (navigator.onLine && Date.now() - lastRateMs > 12 * 3600 * 1000) {
                Finanzas.extras.fetchLiveExchangeRates(state, true).then((ok) => {
                    if (ok) saveData(state, true);
                });
            }
        }
        if (Finanzas.importer) {
            Finanzas.importer.init({
                getState: () => state,
                onStateChanged: saveAndRender
            });
        }
        render();

        // Intro obligatorio de 5 segundos (sin botón de omitir) + PIN opcional + Modal automático de instalación
        runMandatoryIntro(() => {
            const afterUnlock = async () => {
                introFinished = true;
                const installStatus = await getInstallStatus();
                const installBtn = document.getElementById('btn-install-app');

                if (installStatus.installed) {
                    if (installBtn) installBtn.classList.add('hidden');
                    const hasSavedConfig = Boolean(state.monthlyBudgets && Object.keys(state.monthlyBudgets).length > 0);
                    if (!hasSavedConfig && state.transactions.length === 0) openConfig();
                    return;
                }

                // Android / PC: abrir modal solo si el navegador confirmó con beforeinstallprompt que NO está instalada
                if (deferredInstallPrompt && !installModalDismissed) {
                    openInstallModal();
                    return;
                }

                // iPhone / iPad (Safari): mostrar guía solo si no la cerró antes
                if (isIOSDevice() && !installModalDismissed && localStorage.getItem('finanzas_ios_install_dismissed') !== '1') {
                    openInstallModal();
                    return;
                }

                const hasSavedConfig = Boolean(state.monthlyBudgets && Object.keys(state.monthlyBudgets).length > 0);
                if (!hasSavedConfig && state.transactions.length === 0) openConfig();
            };
            if (Finanzas.wealth) {
                Finanzas.wealth.showPinLockIfEnabled(afterUnlock);
            } else {
                afterUnlock();
            }
        });
    });
})();
