(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { SUBCATEGORIES, PAYMENT_METHODS } = Finanzas.CONSTANTS;
    const { formatCOP, parseClean, escapeHTML, toDateInputValue } = Finanzas.utils;
    const { showToast } = Finanzas.ui;

    let getState = () => null;
    let onStateChanged = () => {};
    let parsedRows = [];

    const MONTH_MAP = {
        ene: 0, jan: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5,
        jul: 6, ago: 7, aug: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, dec: 11
    };

    const IGNORE_LINE_REGEX = /(saldo\s+(anterior|inicial|final|total|disponible)|total\s+(cargos|abonos|débitos|créditos|movimientos)|extracto\s+de\s+cuenta|p[aá]gina\s+\d|resumen\s+del\s+mes|fecha\s+descripci[oó]n|cuota\s+de\s+manejo\s+total|estado\s+de\s+cuenta)/i;

    const CLASSIFICATION_RULES = [
        // Ingresos
        { re: /\b(n[oó]mina|sueldo|salario|abono\s+intereses|consignaci[oó]n|pago\s+recibido|transferencia\s+recibida|dep[oó]sito|reembolso|devoluci[oó]n|honorarios|comisi[oó]n\s+ganada)\b/i, cat: 'extra', sub: 'Ingreso / Ventas' },
        // Ahorro / Inversión
        { re: /\b(cdt|fiducuenta|bolsillo|ahorro|inversi[oó]n|trii|tyba|fondo\s+de\s+inversi[oó]n)\b/i, cat: 'savings', sub: 'Ahorro / Inversión' },
        // Deudas / Créditos
        { re: /\b(cuota\s+cr[eé]dito|pago\s+tarjeta|pago\s+tc|pr[eé]stamo|libranza|sistecredito|addi|cuota\s+manejo|intereses\s+mora)\b/i, cat: 'needs', sub: 'Deudas' },
        // Vivienda
        { re: /\b(arriendo|alquiler|administraci[oó]n\s+conj|inmobiliaria|hipoteca)\b/i, cat: 'needs', sub: 'Vivienda' },
        // Servicios públicos y telecom
        { re: /\b(epm|enel|codensa|vanti|acueducto|triple\s*a|aire|afinia|emcali|celsia|gas\s+natural|claro|movistar|tigo|wom|etb|directv|starlink|internet|energ[ií]a|agua|luz)\b/i, cat: 'needs', sub: 'Servicios' },
        // Alimentación y supermercados
        { re: /\b(d1|tiendas\s+d1|ara|jer[oó]nimo\s+martins|isimo|[ií]simo|exito|[eé]xito|carulla|ol[ií]mpica|jumbo|metro|makro|alkosto|pricesmart|supermercado|fruver|carnicer[ií]a|panader[ií]a|mercado|rappi|ifood|almuerzo|restaurante|corrientazo|crepes|frisby|kokoriko|el\s+corral|mcdonald|burger\s+king|kfc|domino|pizza|sushi|pollo)\b/i, cat: 'needs', sub: 'Alimentación' },
        // Transporte y combustible
        { re: /\b(uber|didi|indrive|cabify|taxi|transmilenio|tullave|sitp|metro\s+med|mio|terpel|primax|biomax|texaco|esso|petrobras|gasolina|peaje|parqueadero|estacionamiento|avianca|latam|wingo|jetsmart|viva\s+air|bus|flota|terminal)\b/i, cat: 'needs', sub: 'Transporte' },
        // Salud
        { re: /\b(farmatodo|cruz\s+verde|drogas\s+la\s+rebaja|cafam|colsubsidio\s+drog|locatel|droguer[ií]a|farmacia|eps|sura|sanitas|compensar|nueva\s+eps|m[eé]dico|cl[ií]nica|hospital|odontolog|laboratorio|[oó]ptica)\b/i, cat: 'needs', sub: 'Salud' },
        // Educación
        { re: /\b(universidad|colegio|matr[ií]cula|icfes|udemy|coursera|platzi|duolingo|librer[ií]a|panamericana|papeler[ií]a|curso)\b/i, cat: 'needs', sub: 'Educación' },
        // Café y antojos
        { re: /\b(juan\s+valdez|starbucks|tostao|oma|dunkin|krispy|helader[ií]a|pops|crem\s+helado|caf[eé]|tinto|postre|bar|licor|cerveza|bbc|pola)\b/i, cat: 'wants', sub: 'Café / Antojos' },
        // Entretenimiento y suscripciones
        { re: /\b(netflix|spotify|disney|hbo|max|prime\s+video|youtube|apple\.com|google\s+play|steam|playstation|xbox|nintendo|cine\s+colombia|cinemark|procinal|royal\s+films|smart\s*fit|bodytech|gym|gimnasio|boleta|tuboleta|eticket)\b/i, cat: 'wants', sub: 'Entretenimiento' },
        // Compras
        { re: /\b(amazon|mercadolibre|mercado\s+pago|temu|shein|aliexpress|falabella|homecenter|zara|h&m|bershka|pull&bear|koaj|arturo\s+calle|studio\s+f|adidas|nike|decathlon|apple\s+store|ktronix)\b/i, cat: 'wants', sub: 'Compras' }
    ];

    function detectPaymentMethodFromText(text, fallbackMethod) {
        const t = (text || '').toLowerCase();
        if (t.includes('nequi')) return 'Nequi / Daviplata';
        if (t.includes('daviplata')) return 'Nequi / Daviplata';
        if (/\b(tc|t\.c\.|tarjeta\s+cr[eé]dito|mastercard|visa|amex|nu\s+cr[eé]dito)\b/i.test(t)) return 'Tarjeta Crédito';
        if (/\b(d[eé]bito|pos|dat[aá]fono)\b/i.test(t)) return 'Débito';
        if (/\b(pse|transferencia|ach|bre-b)\b/i.test(t)) return 'Transferencia';
        if (/\b(cajero|retiro\s+efectivo)\b/i.test(t)) return 'Efectivo';
        return fallbackMethod || 'Débito';
    }

    function cleanMerchantName(raw) {
        let s = (raw || '')
            .replace(/\b(compra\s+(pos|en|nacional|internacional|virtual|con\s+tarjeta)|pago\s+(pse|en|de|a|interbancario|sucursal\s+virtual)|transferencia\s+(a|de|hacia|desde|cta|cuenta)|transf\s+a|retiro\s+cajero|abono\s+a\s+cuenta)\b/gi, '')
            .replace(/\b(bogota|medellin|cali|barranquilla|cartagena|colombia|co|col|usd|cop)\b/gi, '')
            .replace(/\*{2,}\d{2,4}/g, '')
            .replace(/\b\d{6,}\b/g, '')
            .replace(/[|;_]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        if (!s) s = (raw || 'Movimiento bancario').trim();
        if (s.length > 48) s = s.slice(0, 48).trim();
        return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/\b([a-záéíóúñ])/g, (m, c) => (s.length <= 4 ? c.toUpperCase() : m));
    }

    function classifyMovement(description, isIncome) {
        for (const rule of CLASSIFICATION_RULES) {
            if (rule.re.test(description)) {
                if (isIncome && rule.cat !== 'extra') {
                    return { category: 'extra', subcategory: 'Ingreso / Ventas' };
                }
                return { category: rule.cat, subcategory: rule.sub };
            }
        }
        if (isIncome) return { category: 'extra', subcategory: 'Ingreso / Ventas' };
        return { category: 'wants', subcategory: 'Otros' };
    }

    function parseFlexibleDate(str) {
        const now = new Date();
        const currYear = now.getFullYear();

        // YYYY-MM-DD o YYYY/MM/DD
        let m = str.match(/\b(20\d{2})[\/\-](0?[1-9]|1[0-2])[\/\-](0?[1-9]|[12]\d|3[01])\b/);
        if (m) {
            return {
                date: `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`,
                matched: m[0]
            };
        }

        // DD/MM/YYYY o DD-MM-YYYY o DD/MM/YY
        m = str.match(/\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2}|\d{2})\b/);
        if (m) {
            const year = m[3].length === 2 ? `20${m[3]}` : m[3];
            return {
                date: `${year}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`,
                matched: m[0]
            };
        }

        // DD MMM YYYY o DD MMM (ej. 15 Dic 2026, 04 ENE)
        m = str.match(/\b(0?[1-9]|[12]\d|3[01])[\s\-\/]+(ene|jan|feb|mar|abr|apr|may|jun|jul|ago|aug|sep|set|oct|nov|dic|dec)[a-z]*[\s\-\/]*(20\d{2})?\b/i);
        if (m) {
            const monthIdx = MONTH_MAP[m[2].toLowerCase().slice(0, 3)];
            const year = m[3] || currYear;
            return {
                date: `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`,
                matched: m[0]
            };
        }

        // DD/MM sin año (ej. 28/12)
        m = str.match(/\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\b/);
        if (m) {
            return {
                date: `${currYear}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`,
                matched: m[0]
            };
        }

        return null;
    }

    function parseMoneyToken(token) {
        const isNeg = token.includes('-') || (token.includes('(') && token.includes(')')) || /\bDB\b/i.test(token);
        const isPos = token.includes('+') || /\bCR\b/i.test(token);
        let clean = token.replace(/[^0-9.,]/g, '');
        if (!clean) return null;

        // Detectar decimales al final (.00 o ,00)
        if (/,\d{2}$/.test(clean) && clean.includes('.')) {
            // Formato 1.250.000,00 -> quitar puntos, cambiar coma por punto
            clean = clean.replace(/\./g, '').replace(',', '.');
        } else if (/\.\d{2}$/.test(clean) && clean.includes(',')) {
            // Formato 1,250,000.00 -> quitar comas
            clean = clean.replace(/,/g, '');
        } else if (/[.,]\d{2}$/.test(clean)) {
            // Un solo separador decimal al final (45000.00 o 45000,00)
            clean = clean.replace(',', '.');
        } else {
            // Separadores de miles sin decimales (45.000 o 45,000)
            clean = clean.replace(/[.,]/g, '');
        }

        const val = Math.round(parseFloat(clean));
        if (!val || Number.isNaN(val) || val < 100) return null;
        return { value: val, isNeg, isPos };
    }

    function parseStatementLines(lines, defaultPaymentMethod) {
        const state = getState();
        const existing = (state && state.transactions) || [];
        const results = [];

        lines.forEach((rawLine) => {
            const line = String(rawLine || '').trim();
            if (line.length < 8 || IGNORE_LINE_REGEX.test(line)) return;

            const dateInfo = parseFlexibleDate(line);
            if (!dateInfo) return;

            // Buscar montos monetarios en la línea
            const moneyRegex = /(?:\(\s*)?[+\-]?\s*\$?\s*\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?(?:\s*\))?(?:\s*(?:CR|DB))?|[+\-]?\s*\$\s*\d+(?:[.,]\d{2})?|[+\-]\s*\d{3,9}(?:[.,]\d{2})?/gi;
            const matches = line.match(moneyRegex);
            if (!matches || matches.length === 0) return;

            const parsedAmounts = matches
                .map(m => ({ raw: m, parsed: parseMoneyToken(m) }))
                .filter(x => x.parsed && x.parsed.value >= 100 && x.parsed.value < 1000000000);

            if (parsedAmounts.length === 0) return;

            // Si hay 2 o más montos (ej. Valor Movimiento + Saldo), normalmente el penúltimo es el movimiento y el último el saldo acumulado
            const chosen = parsedAmounts.length >= 2 ? parsedAmounts[parsedAmounts.length - 2] : parsedAmounts[0];
            const amount = chosen.parsed.value;

            // Extraer descripción quitando la fecha y los montos
            let desc = line.replace(dateInfo.matched, ' ');
            parsedAmounts.forEach(a => { desc = desc.replace(a.raw, ' '); });
            desc = desc.replace(/\s+/g, ' ').trim();
            if (desc.length < 2) return;

            const looksLikeIncome =
                chosen.parsed.isPos ||
                (!chosen.parsed.isNeg && /\b(abono|consignaci[oó]n|n[oó]mina|sueldo|recibido|dep[oó]sito|devoluci[oó]n|reembolso|transferencia\s+de|ingreso)\b/i.test(desc));

            const cleanName = cleanMerchantName(desc);
            const { category, subcategory } = classifyMovement(desc, looksLikeIncome);
            const paymentMethod = detectPaymentMethodFromText(line, defaultPaymentMethod);

            const isDuplicate = existing.some(t =>
                toDateInputValue(new Date(t.date)) === dateInfo.date &&
                Math.abs(t.amount - amount) < 10 &&
                (t.name || '').toLowerCase() === cleanName.toLowerCase()
            );

            results.push({
                selected: !isDuplicate,
                isDuplicate,
                date: dateInfo.date,
                name: cleanName,
                rawDesc: desc,
                amount,
                category,
                subcategory,
                paymentMethod
            });
        });

        return results;
    }

    async function extractLinesFromPDF(file) {
        if (!window.pdfjsLib) {
            throw new Error('La librería lectora de PDF no cargó todavía.');
        }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

        const arrayBuffer = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const allLines = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();

            // Agrupar fragmentos por coordenada Y (fila visual de la tabla)
            const rowsMap = [];
            textContent.items.forEach(item => {
                const str = (item.str || '').trim();
                if (!str) return;
                const y = item.transform[5];
                const x = item.transform[4];

                let row = rowsMap.find(r => Math.abs(r.y - y) < 4);
                if (!row) {
                    row = { y, items: [] };
                    rowsMap.push(row);
                }
                row.items.push({ x, str });
            });

            rowsMap.sort((a, b) => b.y - a.y);
            rowsMap.forEach(row => {
                row.items.sort((a, b) => a.x - b.x);
                const joined = row.items.map(i => i.str).join(' ');
                if (joined.trim()) allLines.push(joined);
            });
        }

        return allLines;
    }

    function extractLinesFromTextOrCSV(text) {
        return String(text || '')
            .split(/\r?\n/)
            .map(l => l.replace(/[;\t]+/g, ' ').replace(/"/g, '').trim())
            .filter(Boolean);
    }

    function renderPreview() {
        const listEl = document.getElementById('import-preview-list');
        const summaryEl = document.getElementById('import-preview-summary');
        const confirmBtn = document.getElementById('btn-confirm-statement-import');

        if (parsedRows.length === 0) {
            listEl.innerHTML = '<p class="text-center text-xs text-gray-400 py-6">Sube un extracto PDF, CSV o pega el texto para analizar los movimientos.</p>';
            summaryEl.innerText = '';
            confirmBtn.disabled = true;
            confirmBtn.innerText = '✅ Importar seleccionados';
            return;
        }

        const selectedCount = parsedRows.filter(r => r.selected).length;
        const expensesCount = parsedRows.filter(r => r.selected && r.category !== 'extra').length;
        const incomesCount = parsedRows.filter(r => r.selected && r.category === 'extra').length;

        summaryEl.innerText = `${parsedRows.length} detectado(s) · ${expensesCount} gasto(s) y ${incomesCount} ingreso(s) marcados`;
        confirmBtn.disabled = selectedCount === 0;
        confirmBtn.innerText = `✅ Importar ${selectedCount} movimiento(s)`;

        const subOptions = (selectedSub) =>
            SUBCATEGORIES.map(s => `<option value="${escapeHTML(s)}" ${s === selectedSub ? 'selected' : ''}>${escapeHTML(s)}</option>`).join('');

        listEl.innerHTML = parsedRows
            .map((r, idx) => `
                <div class="bg-gray-50 dark:bg-slate-800/70 rounded-xl p-2.5 border ${r.selected ? 'border-indigo-300 dark:border-indigo-700' : 'border-gray-200 dark:border-slate-700 opacity-60'} space-y-2">
                    <div class="flex items-center gap-2">
                        <input type="checkbox" data-imp-check="${idx}" ${r.selected ? 'checked' : ''} class="rounded shrink-0">
                        <input type="text" data-imp-name="${idx}" value="${escapeHTML(r.name)}" class="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded px-2 py-1 text-xs font-bold outline-none dark:text-white">
                        <span class="font-mono text-xs font-bold shrink-0 ${r.category === 'extra' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}">
                            ${r.category === 'extra' ? '+' : '-'}$ ${formatCOP(r.amount)}
                        </span>
                    </div>
                    <div class="grid grid-cols-3 gap-1.5">
                        <input type="date" data-imp-date="${idx}" value="${r.date}" class="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded px-1.5 py-1 text-[10px] outline-none dark:text-white">
                        <select data-imp-cat="${idx}" class="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded px-1.5 py-1 text-[10px] outline-none dark:text-white">
                            <option value="needs" ${r.category === 'needs' ? 'selected' : ''}>Fijos</option>
                            <option value="wants" ${r.category === 'wants' ? 'selected' : ''}>Gustos</option>
                            <option value="savings" ${r.category === 'savings' ? 'selected' : ''}>Ahorro</option>
                            <option value="extra" ${r.category === 'extra' ? 'selected' : ''}>💰 Ingreso</option>
                        </select>
                        <select data-imp-sub="${idx}" class="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded px-1.5 py-1 text-[10px] outline-none dark:text-white">
                            ${subOptions(r.subcategory)}
                        </select>
                    </div>
                    ${r.isDuplicate ? '<p class="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">⚠️ Posible duplicado (desmarcado automáticamente)</p>' : ''}
                </div>
            `)
            .join('');
    }

    async function handleFileUpload(file) {
        if (!file) return;
        const defaultMethod = document.getElementById('import-default-method').value || 'Débito';
        const statusEl = document.getElementById('import-file-status');
        statusEl.innerText = `Analizando "${file.name}"...`;

        try {
            let lines = [];
            if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
                lines = await extractLinesFromPDF(file);
            } else {
                const text = await file.text();
                lines = extractLinesFromTextOrCSV(text);
            }

            parsedRows = parseStatementLines(lines, defaultMethod);
            statusEl.innerText = parsedRows.length > 0
                ? `✅ ${parsedRows.length} movimiento(s) extraídos de "${file.name}".`
                : `No se detectaron filas con fecha y monto en "${file.name}". Si el PDF es una imagen escaneada, prueba copiar/pegar el texto o subir el CSV.`;
            renderPreview();
        } catch (err) {
            statusEl.innerText = `Error: ${err.message}`;
            showToast('No se pudo leer el extracto. Verifica que no tenga contraseña.', { type: 'error', duration: 4000 });
        }
    }

    function handlePasteParse() {
        const rawText = document.getElementById('import-paste-text').value;
        const defaultMethod = document.getElementById('import-default-method').value || 'Débito';
        if (!rawText.trim()) {
            showToast('Pega primero las líneas de tu extracto.', { type: 'warning' });
            return;
        }
        const lines = extractLinesFromTextOrCSV(rawText);
        parsedRows = parseStatementLines(lines, defaultMethod);
        document.getElementById('import-file-status').innerText = parsedRows.length > 0
            ? `✅ ${parsedRows.length} movimiento(s) detectados del texto pegado.`
            : 'No se detectaron fechas y montos válidos en el texto pegado.';
        renderPreview();
    }

    function confirmImport() {
        const state = getState();
        const toAdd = parsedRows.filter(r => r.selected);
        if (toAdd.length === 0) return;

        toAdd.forEach((r, idx) => {
            const parts = r.date.split('-').map(Number);
            const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
            state.transactions.unshift({
                id: Date.now() + idx,
                date: d.toISOString(),
                name: r.name,
                baseAmount: r.amount,
                amount: r.amount,
                category: r.category,
                subcategory: r.subcategory,
                paymentMethod: r.paymentMethod,
                note: `Importado de extracto (${r.rawDesc.slice(0, 40)})`,
                receipt: '',
                tax: 0,
                taxRate: 0
            });
            if (!state.concepts.includes(r.name)) state.concepts.push(r.name);
        });

        parsedRows = [];
        document.getElementById('import-paste-text').value = '';
        document.getElementById('import-file-input').value = '';
        document.getElementById('import-file-status').innerText = '';
        document.getElementById('modal-import-statement').classList.add('hidden');
        onStateChanged();
        showToast(`📥 ${toAdd.length} movimiento(s) importados y clasificados.`, { type: 'success', duration: 3500 });
    }

    function openImportModal() {
        renderPreview();
        document.getElementById('modal-import-statement').classList.remove('hidden');
    }

    function closeImportModal() {
        document.getElementById('modal-import-statement').classList.add('hidden');
    }

    function init(hooks) {
        getState = hooks.getState;
        onStateChanged = hooks.onStateChanged;

        const pmSel = document.getElementById('import-default-method');
        if (pmSel) {
            pmSel.innerHTML = PAYMENT_METHODS.map(p => `<option value="${escapeHTML(p)}">${escapeHTML(p)}</option>`).join('');
            pmSel.value = 'Débito';
        }

        document.getElementById('btn-open-importer').addEventListener('click', openImportModal);
        document.getElementById('btn-close-importer').addEventListener('click', closeImportModal);
        document.getElementById('import-file-input').addEventListener('change', (e) => {
            handleFileUpload(e.target.files[0]);
        });
        document.getElementById('btn-parse-paste').addEventListener('click', handlePasteParse);
        document.getElementById('btn-confirm-statement-import').addEventListener('click', confirmImport);

        const listEl = document.getElementById('import-preview-list');
        listEl.addEventListener('change', (e) => {
            if (e.target.dataset.impCheck !== undefined) {
                parsedRows[Number(e.target.dataset.impCheck)].selected = e.target.checked;
                renderPreview();
            } else if (e.target.dataset.impName !== undefined) {
                parsedRows[Number(e.target.dataset.impName)].name = e.target.value.trim() || 'Movimiento';
            } else if (e.target.dataset.impDate !== undefined) {
                parsedRows[Number(e.target.dataset.impDate)].date = e.target.value;
            } else if (e.target.dataset.impCat !== undefined) {
                parsedRows[Number(e.target.dataset.impCat)].category = e.target.value;
                renderPreview();
            } else if (e.target.dataset.impSub !== undefined) {
                parsedRows[Number(e.target.dataset.impSub)].subcategory = e.target.value;
            }
        });

        const modal = document.getElementById('modal-import-statement');
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeImportModal();
        });
    }

    Finanzas.importer = { init, openImportModal, closeImportModal };
})();
