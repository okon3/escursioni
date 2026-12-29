// Client minimo per la API personale ufficiale di Garmin Connect.
// https://developer.garmin.com/gc-developer-program/personal/personal-api/
//
// La chiave sta in GARMIN_PERSONAL_API_KEY, nel file .env del progetto, escluso da git.
// Chiave e token non vanno mai stampati, nemmeno nei messaggi di errore.

import { fileURLToPath } from 'node:url';

const BASE = 'https://personal.connectapi.garmin.com';
const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function readKey() {
  try { process.loadEnvFile(ENV_FILE); } catch { /* senza .env vale la variabile d'ambiente */ }
  const key = process.env.GARMIN_PERSONAL_API_KEY?.trim();
  if (!key) throw new Error(`Manca la chiave Garmin. Creala su ${KEY_PAGE} e scrivi GARMIN_PERSONAL_API_KEY=... in ${ENV_FILE}`);
  return key;
}

/** Riprova quando Garmin chiede di rallentare o ha un problema passeggero. */
async function request(url, options, tries = 5) {
  for (let attempt = 1; ; attempt++) {
    let response;
    try {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(60_000) });
    } catch (error) {
      if (attempt >= tries) throw error;
      await wait(2000 * attempt);
      continue;
    }
    if (response.ok) return response;
    const retry = response.status === 429 || response.status >= 500;
    if (!retry || attempt >= tries) {
      const path = new URL(url).pathname;
      if (response.status === 401) throw new Error(`Garmin rifiuta la chiave (401): forse è scaduta o è stata cancellata. ${KEY_PAGE}`);
      throw new Error(`Garmin risponde ${response.status} a ${path}`);
    }
    const asked = Number(response.headers.get('retry-after'));
    await wait(asked > 0 ? Math.min(asked, 300) * 1000 : 5000 * 2 ** (attempt - 1));
  }
}

export async function connect() {
  const answer = await request(`${BASE}/personalapitoken-service/personal-api/personal-api-key/token`, {
    method: 'POST',
    headers: { Authorization: `ApiKey ${readKey()}` },
  });
  // Garmin risponde con il token nudo, non con un JSON.
  const token = (await answer.text()).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new Error('Garmin non ha risposto con un token riconoscibile.');

  const get = (path, params = {}) => {
    const url = new URL(path, BASE);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
    return request(url, { headers: { Authorization: `Bearer ${token}` } });
  };

  return {
    types: async () => (await get('/activity-service/activity/activityTypes/simple')).json(),

    /** Tutte le attività, dalla più vecchia, una pagina alla volta. */
    async *activities(filter = {}) {
      const limit = 99;
      for (let start = 0; ; start += limit) {
        const page = await (await get('/activitylist-service/activities/search/activities', {
          sortOrder: 'asc', ...filter, start, limit,
        })).json();
        const rows = Array.isArray(page) ? page : page.activities ?? page.activityList ?? [];
        yield* rows;
        if (rows.length < limit) return;
        await wait(400);
      }
    },

    /** Il file originale, dentro uno ZIP. */
    original: async (id) => Buffer.from(await (await get(`/download-service/files/activity/${id}`)).arrayBuffer()),
  };
}
