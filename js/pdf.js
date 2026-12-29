(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { FILTER_LABELS, MONTH_NAMES } = Finanzas.CONSTANTS;
    const { formatCOP } = Finanzas.utils;
    const { getMonthSummary } = Finanzas.storage;
    const { showToast } = Finanzas.ui;

    function generatePDF(state, currentDate) {
        if (!window.jspdf) {
            showToast('La librería PDF no está disponible todavía.', { type: 'warning' });
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const { budget, transactions, totalSpent, totalExtra, totalTax, balance } = getMonthSummary(state, currentDate);
        const defaultRate = state.taxRate ?? 4;
        const monthTitle = `${MONTH_NAMES[currentDate.getMonth()]} ${currentDate.getFullYear()}`;

        doc.setFontSize(16);
        doc.text(`Extracto Financiero — ${monthTitle}`, 14, 20);
        doc.setFontSize(10);
        doc.text(`Juan Miguel Rios Redondo · Generado el ${new Date().toLocaleDateString('es-CO')}`, 14, 26);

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
            startY: 35,
            head: [['Fecha', 'Concepto / Nota', 'Tipo', 'Detalle', 'Monto']],
            body: rows.length ? rows : [['-', 'Sin movimientos registrados', '-', '-', '$ 0']],
            styles: { fontSize: 8 }
        });

        const finalY = doc.lastAutoTable.finalY + 10;

        doc.text('Resumen Mensual:', 14, finalY + 5);
        doc.text(`Base: $ ${formatCOP(budget.income)}`, 14, finalY + 12);
        doc.text(`Extra: + $ ${formatCOP(totalExtra)}`, 14, finalY + 18);
        doc.text(`Gastado: - $ ${formatCOP(totalSpent)}`, 14, finalY + 24);
        if (totalTax > 0) {
            doc.text(`(Incluye impuestos ${defaultRate}x1000: $ ${formatCOP(totalTax)})`, 14, finalY + 30);
        }

        doc.setFont(undefined, 'bold');
        doc.text(`Disponible Final: $ ${formatCOP(balance)}`, 14, finalY + 40);

        const fileTag = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
        doc.save(`finanzas-${fileTag}.pdf`);
        showToast('Extracto PDF descargado.', { type: 'success' });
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
