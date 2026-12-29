(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { FILTER_LABELS, MONTH_NAMES } = Finanzas.CONSTANTS;
    const { formatCOP } = Finanzas.utils;
    const { getMonthSummary, getFinancialIdealAnalysis } = Finanzas.storage;
    const { showToast } = Finanzas.ui;

    function generatePDF(state, currentDate) {
        if (!window.jspdf) {
            showToast('La librería PDF no está disponible todavía.', { type: 'warning' });
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const { budget, transactions, totalSpent, totalExtra, totalTax, balance } = getMonthSummary(state, currentDate);
        const ideal = getFinancialIdealAnalysis(state, currentDate);
        const defaultRate = state.taxRate ?? 4;
        const monthTitle = `${MONTH_NAMES[currentDate.getMonth()]} ${currentDate.getFullYear()}`;

        doc.setFontSize(16);
        doc.text(`Informe Financiero Ejecutivo — ${monthTitle}`, 14, 18);
        doc.setFontSize(9);
        doc.text(`Juan Miguel Rios Redondo · Generado el ${new Date().toLocaleDateString('es-CO')}`, 14, 24);

        // Resumen rápido superior
        doc.setFontSize(10);
        doc.text(
            `Ingresos: $ ${formatCOP(budget.income + totalExtra)}   |   Gastado: $ ${formatCOP(totalSpent)}   |   Disponible: $ ${formatCOP(balance)}   |   Salud: ${ideal.hasData ? ideal.score + '/100' : 'N/A'}`,
            14,
            31
        );

        const rows = transactions.map(t => {
            const rate = t.taxRate ?? defaultRate;
            const detail = [t.subcategory || '', t.paymentMethod || ''].filter(Boolean).join(' · ');
            return [
                new Date(t.date).toLocaleDateString('es-CO'),
                t.name + (t.tax ? ` (+${rate}x1000)` : '') + (t.note ? ` — ${t.note}` : ''),
                FILTER_LABELS[t.category] || t.category,
                detail || '-',
                `${t.category === 'extra' ? '+' : '-'}$ ${formatCOP(t.amount)}`
            ];
        });

        doc.autoTable({
            startY: 36,
            head: [['Fecha', 'Concepto / Nota', 'Tipo', 'Detalle', 'Monto']],
            body: rows.length ? rows : [['-', 'Sin movimientos registrados', '-', '-', '$ 0']],
            styles: { fontSize: 8 }
        });

        let y = doc.lastAutoTable.finalY + 10;
        if (y > 240) { doc.addPage(); y = 20; }

        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.text('Resumen Mensual', 14, y);
        doc.setFont(undefined, 'normal');
        doc.setFontSize(9);
        doc.text(`Base fija: $ ${formatCOP(budget.income)}   ·   Entradas/Ingresos: +$ ${formatCOP(totalExtra)}   ·   Gastado: -$ ${formatCOP(totalSpent)}`, 14, y + 6);
        if (totalTax > 0) {
            doc.text(`Impuestos (${defaultRate}x1000): $ ${formatCOP(totalTax)}`, 14, y + 12);
            y += 6;
        }
        const debtsAll = state.debts || [];
        const owePending = debtsAll.filter(d => d.type === 'owe').reduce((a, d) => a + Math.max(0, d.total - d.paid), 0);
        const owedPending = debtsAll.filter(d => d.type === 'owed').reduce((a, d) => a + Math.max(0, d.total - d.paid), 0);
        const netWorth = balance + owedPending - owePending;

        doc.setFont(undefined, 'bold');
        doc.text(`Disponible Final (Mes): $ ${formatCOP(balance)}   |   Balance Neto Real (con Deudas): ${netWorth < 0 ? '-' : ''}$ ${formatCOP(Math.abs(netWorth))}`, 14, y + 13);
        doc.setFont(undefined, 'normal');
        y += 22;

        // Saldos por billetera
        if (Finanzas.wealth && typeof Finanzas.wealth.computeWalletBalances === 'function') {
            const wallets = Finanzas.wealth.computeWalletBalances(state);
            const walletRows = Object.entries(wallets).map(([w, amt]) => [w, `${amt < 0 ? '-' : ''}$ ${formatCOP(Math.abs(amt))}`]);
            if (y > 235) { doc.addPage(); y = 20; }
            doc.setFont(undefined, 'bold');
            doc.text('Saldos por Billetera', 14, y);
            doc.autoTable({
                startY: y + 3,
                head: [['Cuenta / Billetera', 'Saldo Actual']],
                body: walletRows,
                styles: { fontSize: 8 }
            });
            y = doc.lastAutoTable.finalY + 10;
        }

        // Deudas activas
        const activeDebts = (state.debts || []).filter(d => d.paid < d.total);
        if (activeDebts.length > 0) {
            if (y > 235) { doc.addPage(); y = 20; }
            doc.setFont(undefined, 'bold');
            doc.text('Deudas y Cuentas por Cobrar Activas', 14, y);
            doc.autoTable({
                startY: y + 3,
                head: [['Tipo', 'Persona / Entidad', 'Total', 'Pagado', 'Pendiente']],
                body: activeDebts.map(d => [
                    d.type === 'owe' ? 'Debo' : 'Me deben',
                    d.name,
                    `$ ${formatCOP(d.total)}`,
                    `$ ${formatCOP(d.paid)}`,
                    `$ ${formatCOP(Math.max(0, d.total - d.paid))}`
                ]),
                styles: { fontSize: 8 }
            });
            y = doc.lastAutoTable.finalY + 10;
        }

        // Metas de ahorro
        const goals = state.goals || [];
        if (goals.length > 0) {
            if (y > 235) { doc.addPage(); y = 20; }
            doc.setFont(undefined, 'bold');
            doc.text('Metas de Ahorro', 14, y);
            doc.autoTable({
                startY: y + 3,
                head: [['Meta', 'Ahorrado', 'Objetivo', 'Avance']],
                body: goals.map(g => [
                    g.name,
                    `$ ${formatCOP(g.saved)}`,
                    `$ ${formatCOP(g.target)}`,
                    `${g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 100}%`
                ]),
                styles: { fontSize: 8 }
            });
        }

        const fileTag = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
        doc.save(`finanzas-ejecutivo-${fileTag}.pdf`);
        showToast('Informe PDF Ejecutivo descargado.', { type: 'success' });
    }

    function escapeCsvCell(val) {
        const str = String(val ?? '').replace(/"/g, '""');
        return `"${str}"`;
    }

    function exportCSV(state, currentDate) {
        const { transactions } = getMonthSummary(state, currentDate);
        const headers = ['Fecha', 'Concepto', 'Categoría', 'Subcategoría', 'Método de Pago', 'Nota', 'Impuesto', 'Monto'];

        const rows = transactions.map(t => [
            new Date(t.date).toLocaleDateString('es-CO'),
            t.name || '',
            FILTER_LABELS[t.category] || t.category,
            t.subcategory || 'Otros',
            t.paymentMethod || 'Efectivo',
            t.note || '',
            t.tax || 0,
            t.category === 'extra' ? t.amount : -t.amount
        ]);

        const csvLines = [headers, ...rows].map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
        const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        const fileTag = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
        anchor.href = url;
        anchor.download = `finanzas-${fileTag}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Archivo Excel/CSV descargado.', { type: 'success' });
    }

    Finanzas.pdf = { generatePDF, exportCSV };
})();
