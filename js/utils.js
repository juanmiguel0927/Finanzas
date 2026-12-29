(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { CATEGORY_ICONS, SMART_ICONS, MONTH_NAMES, CURRENCIES } = Finanzas.CONSTANTS;

    let activeCurrency = CURRENCIES.COP;
    let numFormatter = new Intl.NumberFormat(activeCurrency.locale);

    function setActiveCurrency(code) {
        activeCurrency = CURRENCIES[code] || CURRENCIES.COP;
        numFormatter = new Intl.NumberFormat(activeCurrency.locale);
    }

    function getActiveCurrency() {
        return activeCurrency;
    }

    function getCurrencySymbol() {
        return activeCurrency.symbol || '$';
    }

    function formatCOP(num) {
        return numFormatter.format(Math.round(Number(num) || 0));
    }

    function parseClean(str) {
        return parseFloat(String(str).replace(/[^\d,-]/g, '').replace(/\./g, '').replace(/,/g, '.')) || 0;
    }

    function formatInput(el) {
        const val = el.value.replace(/\D/g, '');
        el.value = val !== '' ? numFormatter.format(parseInt(val, 10)) : '';
    }

    function getMonthKey(date) {
        return `${date.getFullYear()}-${date.getMonth()}`;
    }

    function toDateInputValue(date) {
        const d = date instanceof Date ? date : new Date(date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function parseDateInputValue(dateStr) {
        if (!dateStr) return new Date();
        const parts = dateStr.split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
        return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    }

    function getDayGroupLabel(dateKey) {
        const todayKey = toDateInputValue(new Date());
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayKey = toDateInputValue(yesterday);

        if (dateKey === todayKey) return 'Hoy';
        if (dateKey === yesterdayKey) return 'Ayer';

        const d = parseDateInputValue(dateKey);
        return `${d.getDate()} ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
    }

    function escapeHTML(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getIcon(name, category) {
        const lowerName = (name || '').toLowerCase();
        for (const key in SMART_ICONS) {
            if (lowerName.includes(key)) return SMART_ICONS[key];
        }
        return CATEGORY_ICONS[category] || '❓';
    }

    function compressReceiptImage(file, maxSize = 640, quality = 0.65) {
        return new Promise((resolve, reject) => {
            if (!file || !file.type.startsWith('image/')) {
                reject(new Error('Selecciona una imagen válida.'));
                return;
            }
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let { width, height } = img;
                    if (width > maxSize || height > maxSize) {
                        if (width > height) {
                            height = Math.round((height * maxSize) / width);
                            width = maxSize;
                        } else {
                            width = Math.round((width * maxSize) / height);
                            height = maxSize;
                        }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                };
                img.onerror = () => reject(new Error('No se pudo procesar la imagen.'));
                img.src = e.target.result;
            };
            reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
            reader.readAsDataURL(file);
        });
    }

    Finanzas.utils = {
        setActiveCurrency,
        getActiveCurrency,
        getCurrencySymbol,
        formatCOP,
        parseClean,
        formatInput,
        getMonthKey,
        toDateInputValue,
        parseDateInputValue,
        getDayGroupLabel,
        escapeHTML,
        getIcon,
        compressReceiptImage
    };
})();
