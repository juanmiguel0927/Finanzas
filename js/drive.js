(() => {
    const Finanzas = (window.Finanzas = window.Finanzas || {});
    const { GOOGLE_DRIVE } = Finanzas.CONSTANTS;

    const DRIVE_CONFIG_KEY = 'finanzas_drive_config';
    let tokenClient = null;
    let accessToken = null;
    let tokenExpiresAt = 0;
    let gisLoadPromise = null;
    let syncTimer = null;

    function getSavedConfig() {
        try {
            const raw = localStorage.getItem(DRIVE_CONFIG_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return {
                clientId: parsed.clientId || GOOGLE_DRIVE.CLIENT_ID || '',
                email: parsed.email || '',
                fileId: parsed.fileId || '',
                lastSync: parsed.lastSync || '',
                autoSync: parsed.autoSync !== false,
                pendingSync: Boolean(parsed.pendingSync)
            };
        } catch {
            return {
                clientId: GOOGLE_DRIVE.CLIENT_ID || '',
                email: '',
                fileId: '',
                lastSync: '',
                autoSync: true,
                pendingSync: false
            };
        }
    }

    function saveConfig(partial) {
        const current = getSavedConfig();
        const updated = { ...current, ...partial };
        localStorage.setItem(DRIVE_CONFIG_KEY, JSON.stringify(updated));
        return updated;
    }

    function isConnected() {
        return Boolean(accessToken && Date.now() < tokenExpiresAt);
    }

    function hasLinkedAccount() {
        const cfg = getSavedConfig();
        return Boolean(cfg.email || isConnected());
    }

    function loadGisScript() {
        if (window.google && window.google.accounts && window.google.accounts.oauth2) {
            return Promise.resolve();
        }
        if (!navigator.onLine) {
            return Promise.reject(new Error('Sin conexión a internet para conectar con Google Drive.'));
        }
        if (gisLoadPromise) return gisLoadPromise;

        gisLoadPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            script.onload = () => resolve();
            script.onerror = () => {
                gisLoadPromise = null;
                reject(new Error('No se pudo cargar Google Identity Services.'));
            };
            document.head.appendChild(script);
        });
        return gisLoadPromise;
    }

    async function requestAccessToken(promptMode = 'consent') {
        const clientId = (GOOGLE_DRIVE.CLIENT_ID || '').trim();
        if (!clientId) {
            throw new Error('La sincronización con Google Drive no está configurada.');
        }

        await loadGisScript();

        return new Promise((resolve, reject) => {
            tokenClient = window.google.accounts.oauth2.initTokenClient({
                client_id: clientId,
                scope: GOOGLE_DRIVE.SCOPES,
                callback: (resp) => {
                    if (resp.error) {
                        reject(new Error(resp.error_description || resp.error));
                        return;
                    }
                    accessToken = resp.access_token;
                    tokenExpiresAt = Date.now() + ((Number(resp.expires_in) || 3500) - 60) * 1000;
                    resolve(accessToken);
                },
                error_callback: (err) => {
                    reject(new Error(err?.message || 'Autenticación cancelada o bloqueada.'));
                }
            });

            tokenClient.requestAccessToken({ prompt: promptMode });
        });
    }

    async function fetchUserEmail() {
        if (!accessToken) return '';
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (!res.ok) return '';
        const data = await res.json();
        return data.email || '';
    }

    async function findBackupFileMeta() {
        const query = encodeURIComponent(`name='${GOOGLE_DRIVE.FILE_NAME}' and trashed=false`);
        const res = await fetch(
            `https://www.googleapis.com/drive/v3/files?q=${query}&spaces=drive&fields=files(id,name,modifiedTime)`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!res.ok) throw new Error('Error al buscar respaldo en Google Drive.');
        const data = await res.json();
        return data.files && data.files.length > 0 ? data.files[0] : null;
    }

    async function findBackupFileId() {
        const meta = await findBackupFileMeta();
        return meta ? meta.id : '';
    }

    async function checkCloudNewer(localUpdatedAt) {
        if (!navigator.onLine || !isConnected()) return null;
        const meta = await findBackupFileMeta();
        if (!meta || !meta.modifiedTime) return null;
        const cloudMs = new Date(meta.modifiedTime).getTime();
        const localMs = localUpdatedAt ? new Date(localUpdatedAt).getTime() : 0;
        const cfg = getSavedConfig();
        const lastSyncMs = cfg.lastSync ? new Date(cfg.lastSync).getTime() : 0;
        if (cloudMs > localMs + 5000 && cloudMs > lastSyncMs + 5000) {
            return { fileId: meta.id, modifiedTime: meta.modifiedTime };
        }
        return null;
    }

    async function uploadState(state) {
        if (!navigator.onLine) {
            saveConfig({ pendingSync: true });
            throw new Error('Sin conexión. Se sincronizará automáticamente al volver internet.');
        }

        if (!isConnected()) {
            await requestAccessToken('');
        }

        const cfg = getSavedConfig();
        let fileId = cfg.fileId || (await findBackupFileId());

        const metadata = {
            name: GOOGLE_DRIVE.FILE_NAME,
            mimeType: 'application/json'
        };

        const boundary = 'finanzas_drive_boundary_' + Date.now();
        const body =
            `--${boundary}\r\n` +
            'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
            `${JSON.stringify(metadata)}\r\n` +
            `--${boundary}\r\n` +
            'Content-Type: application/json\r\n\r\n' +
            `${JSON.stringify(state)}\r\n` +
            `--${boundary}--`;

        const url = fileId
            ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
            : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

        const res = await fetch(url, {
            method: fileId ? 'PATCH' : 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': `multipart/related; boundary=${boundary}`
            },
            body
        });

        if (!res.ok) {
            if (res.status === 404 && fileId) {
                saveConfig({ fileId: '' });
                return uploadState(state);
            }
            throw new Error('No se pudo subir el respaldo a Google Drive.');
        }

        const data = await res.json();
        const nowIso = new Date().toISOString();
        saveConfig({
            fileId: data.id || fileId,
            lastSync: nowIso,
            pendingSync: false
        });
        return nowIso;
    }

    async function downloadState() {
        if (!navigator.onLine) {
            throw new Error('Necesitas conexión a internet para descargar desde Google Drive.');
        }

        if (!isConnected()) {
            await requestAccessToken('');
        }

        const cfg = getSavedConfig();
        const fileId = cfg.fileId || (await findBackupFileId());
        if (!fileId) {
            throw new Error('No se encontró ningún respaldo previo en esta cuenta de Google Drive.');
        }

        const res = await fetch(
            `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!res.ok) throw new Error('Error al descargar los datos desde Google Drive.');

        const parsed = await res.json();
        saveConfig({
            fileId,
            lastSync: new Date().toISOString(),
            pendingSync: false
        });
        return parsed;
    }

    async function connect() {
        await requestAccessToken('select_account');
        const email = await fetchUserEmail();
        const fileId = await findBackupFileId();
        return saveConfig({ email: email || 'Cuenta conectada', fileId });
    }

    function disconnect() {
        if (accessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
            window.google.accounts.oauth2.revoke(accessToken, () => {});
        }
        accessToken = null;
        tokenExpiresAt = 0;
        const cfg = getSavedConfig();
        saveConfig({
            clientId: cfg.clientId,
            email: '',
            fileId: '',
            lastSync: '',
            pendingSync: false
        });
    }

    function scheduleAutoSync(state, onStatusChange, onConflict) {
        const cfg = getSavedConfig();
        if (!cfg.autoSync || !hasLinkedAccount()) return;

        if (!navigator.onLine || !isConnected()) {
            saveConfig({ pendingSync: true });
            if (onStatusChange) onStatusChange();
            return;
        }

        clearTimeout(syncTimer);
        syncTimer = setTimeout(async () => {
            try {
                const newer = await checkCloudNewer(state.updatedAt);
                if (newer && typeof onConflict === 'function') {
                    onConflict(newer);
                    return;
                }
                await uploadState(state);
                if (onStatusChange) onStatusChange('synced');
            } catch {
                saveConfig({ pendingSync: true });
                if (onStatusChange) onStatusChange('pending');
            }
        }, 2000);
    }

    Finanzas.drive = {
        getSavedConfig,
        saveConfig,
        isConnected,
        hasLinkedAccount,
        connect,
        disconnect,
        checkCloudNewer,
        uploadState,
        downloadState,
        scheduleAutoSync
    };
})();
