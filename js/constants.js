(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});

    Finanzas.CONSTANTS = {
        INTRO_DURATION_MS: 5000, // 5 segundos obligatorios (rango 4-6s)
        DB_KEY: 'finanzas_v78_custom_tax',
        ANT_EXPENSE_THRESHOLD: 20000, // Umbral de gasto hormiga ($ 20.000 COP)
        IDEAL_FINANCIAL: {
            pNeeds: 50,
            pWants: 30,
            pSavings: 20
        },
        CURRENCIES: {
            COP: { code: 'COP', symbol: '$', locale: 'es-CO', label: 'COP ($)' },
            USD: { code: 'USD', symbol: 'US$', locale: 'en-US', label: 'USD (US$)' },
            EUR: { code: 'EUR', symbol: '€', locale: 'es-ES', label: 'EUR (€)' }
        },
        GOOGLE_DRIVE: {
            // OAuth 2.0 Client ID de Google Cloud Console (External / Producción)
            CLIENT_ID: '752854577077-1n30ejfu9tmrge3o0le7k0nlggak0qon.apps.googleusercontent.com',
            SCOPES: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
            FILE_NAME: 'finanzas-cloud-backup.json'
        },
        OLD_KEYS: [
            'finanzas_app_production',
            'finanzas_v75_final_perfect',
            'finanzas_v73_precision_fix',
            'finanzas_v66_clean_monthly',
            'finanzas_v54_data'
        ],
        DEFAULT_BUDGET: {
            income: 0,
            incomeMode: 'variable', // 'fixed' (mensual fijo) | 'variable' (diario / semanal / entradas)
            mNeeds: 0,
            mWants: 0,
            mSavings: 0,
            pNeeds: 50,
            pWants: 30,
            pSavings: 20,
            autoMode: true
        },
        DEFAULT_QUICK_EXPENSES: [
            { id: 1, name: 'Café', amount: 3500, category: 'wants', subcategory: 'Café / Antojos', paymentMethod: 'Efectivo' },
            { id: 2, name: 'Pasaje', amount: 3200, category: 'needs', subcategory: 'Transporte', paymentMethod: 'Efectivo' },
            { id: 3, name: 'Almuerzo', amount: 16000, category: 'needs', subcategory: 'Alimentación', paymentMethod: 'Nequi / Daviplata' },
            { id: 4, name: 'Ingreso diario', amount: 60000, category: 'extra', subcategory: 'Ingreso / Ventas', paymentMethod: 'Efectivo' }
        ],
        SUBCATEGORIES: [
            'Alimentación',
            'Transporte',
            'Vivienda',
            'Servicios',
            'Café / Antojos',
            'Salud',
            'Entretenimiento',
            'Compras',
            'Educación',
            'Deudas',
            'Ahorro / Inversión',
            'Ingreso / Ventas',
            'Otros'
        ],
        PAYMENT_METHODS: [
            'Efectivo',
            'Débito',
            'Nequi / Daviplata',
            'Tarjeta Crédito',
            'Transferencia'
        ],
        WEEKDAYS_SHORT: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
        MONTH_NAMES: [
            'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
        ],
        CATEGORY_ICONS: {
            needs: '🏠',
            wants: '🎉',
            savings: '🐷',
            extra: '💎'
        },
        FILTER_LABELS: {
            all: 'Todo',
            needs: 'Fijos',
            wants: 'Gustos',
            savings: 'Ahorro',
            extra: 'Ingresos'
        },
        THEME: {
            needs: { label: 'Fijos', color: 'bg-blue-500', text: 'text-blue-500' },
            wants: { label: 'Gustos', color: 'bg-pink-500', text: 'text-pink-500' },
            savings: { label: 'Ahorro', color: 'bg-emerald-500', text: 'text-emerald-500' },
            extra: { label: 'Ingresos', color: 'bg-purple-500', text: 'text-purple-500' }
        },
        SMART_ICONS: {
            netflix: '🎬',
            spotify: '🎵',
            mercado: '🛒',
            comida: '🍔',
            almuerzo: '🍽️',
            uber: '🚕',
            pasaje: '🚌',
            transporte: '🚌',
            gasolina: '⛽',
            cine: '🍿',
            arriendo: '🏠',
            luz: '💡',
            agua: '💧',
            internet: '🌐',
            celular: '📱',
            gym: '💪',
            salud: '💊',
            regalo: '🎁',
            viaje: '✈️',
            ropa: '👕',
            cafe: '☕',
            café: '☕',
            cerveza: '🍺',
            ahorro: '🐷',
            banco: '🏦',
            nomina: '💰',
            sueldo: '💰',
            ara: '🛒',
            isimo: '🛒',
            olimpica: '🛒',
            exito: '🛒',
            d1: '🛒'
        }
    };
})();
