import * as SecureStore from 'expo-secure-store';

const SERVER_KEY = 'server';
const TOKEN_KEY = 'token';

export type Vare = {
  id: number;
  navn: string;
  kategori?: string; // tom hvis varen ikke har en kategori
  lokation?: string; // tom hvis varen ikke er tilknyttet et lager
  lokation_id?: number | null;
  antal: number;
  placering: string;
  serienr?: string; // kan mangle i varer gemt af en ældre version
  rmanr?: string;
  beskrivelse: string;
  kode: string;
  opdateret: string;
};

const FORKERT_SERVER =
  'Svaret kom ikke fra lagerserveren. Tjek at adressen peger på Django (normalt port 8000, fx 192.168.1.20:8000), ikke på Expo (port 8081).';

async function laesJson(svar: Response): Promise<any> {
  try {
    return await svar.json();
  } catch {
    throw new Error(FORKERT_SERVER);
  }
}

export type Session = { server: string; token: string };

function rens(server: string) {
  let s = server.trim().replace(/\/+$/, '');
  if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s;
}

export async function hentSession(): Promise<Session | null> {
  const [server, token] = await Promise.all([
    SecureStore.getItemAsync(SERVER_KEY),
    SecureStore.getItemAsync(TOKEN_KEY),
  ]);
  return server && token ? { server, token } : null;
}

export async function hentGemtServer(): Promise<string> {
  return (await SecureStore.getItemAsync(SERVER_KEY)) ?? '';
}

export async function login(server: string, brugernavn: string, kodeord: string): Promise<Session> {
  const s = rens(server);
  let svar: Response;
  try {
    svar = await fetch(`${s}/api/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: brugernavn.trim(), password: kodeord }),
    });
  } catch {
    throw new Error('Kunne ikke få forbindelse til serveren. Tjek adressen.');
  }
  if (svar.status === 400) throw new Error('Forkert brugernavn eller adgangskode.');
  if (!svar.ok) throw new Error(`Serveren svarede med fejl ${svar.status}.`);
  const data = await laesJson(svar);
  const token = data?.token;
  if (typeof token !== 'string' || !token) throw new Error(FORKERT_SERVER);
  await SecureStore.setItemAsync(SERVER_KEY, s);
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  return { server: s, token };
}

export async function logud() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export class IkkeLoggetInd extends Error {}
export class IngenForbindelse extends Error {}

export async function slaaOp(session: Session, kode: string): Promise<Vare | null> {
  let svar: Response;
  try {
    svar = await fetch(`${session.server}/api/varer/${encodeURIComponent(kode.trim())}/`, {
      headers: { Authorization: `Token ${session.token}` },
    });
  } catch {
    throw new Error('Ingen forbindelse til serveren.');
  }
  if (svar.status === 404) return null;
  if (svar.status === 401 || svar.status === 403) throw new IkkeLoggetInd('Log ind igen.');
  if (!svar.ok) throw new Error(`Serveren svarede med fejl ${svar.status}.`);
  const data = await laesJson(svar);
  if (typeof data?.navn !== 'string' || typeof data?.antal !== 'number') {
    throw new Error(FORKERT_SERVER);
  }
  return data as Vare;
}

function auth(session: Session) {
  return { Authorization: `Token ${session.token}` };
}

export async function hentAlleVarer(session: Session): Promise<Vare[]> {
  let svar: Response;
  try {
    svar = await fetch(`${session.server}/api/varer/`, { headers: auth(session) });
  } catch {
    throw new IngenForbindelse('Ingen forbindelse til serveren.');
  }
  if (svar.status === 401 || svar.status === 403) throw new IkkeLoggetInd('Log ind igen.');
  if (!svar.ok) throw new Error(`Serveren svarede med fejl ${svar.status}.`);
  const data = await laesJson(svar);
  if (!Array.isArray(data)) throw new Error(FORKERT_SERVER);
  return data as Vare[];
}

export type UdtagData = {
  klient_id: string;
  kode: string;
  antal: number;
  tidspunkt: string;
};

export type UdtagSvar = { ok: true; vare: Vare } | { ok: false; besked: string; vare?: Vare };

/** Sender et udtag. Kaster IngenForbindelse hvis det skal prøves igen senere. */
export async function sendUdtag(session: Session, udtag: UdtagData): Promise<UdtagSvar> {
  let svar: Response;
  try {
    svar = await fetch(`${session.server}/api/udtag/`, {
      method: 'POST',
      headers: { ...auth(session), 'Content-Type': 'application/json' },
      body: JSON.stringify(udtag),
    });
  } catch {
    throw new IngenForbindelse('Ingen forbindelse til serveren.');
  }
  if (svar.status === 401 || svar.status === 403) throw new IkkeLoggetInd('Log ind igen.');
  if (svar.status >= 500) throw new IngenForbindelse(`Serverfejl ${svar.status}.`);
  const data = await laesJson(svar);
  if (svar.ok) return { ok: true, vare: data.vare };
  if (svar.status === 404) return { ok: false, besked: 'Varen findes ikke længere.' };
  return {
    ok: false,
    besked: data?.fejl ?? `Afvist af serveren (${svar.status}).`,
    vare: data?.vare,
  };
}

export type Mig = {
  brugernavn: string;
  navn: string;
  email: string;
  admin: boolean;
  seneste_udtag: { tidspunkt: string; antal: number; vare: string; kode: string }[];
};

export async function hentMig(session: Session): Promise<Mig> {
  let svar: Response;
  try {
    svar = await fetch(`${session.server}/api/mig/`, { headers: auth(session) });
  } catch {
    throw new IngenForbindelse('Ingen forbindelse til serveren.');
  }
  if (svar.status === 401 || svar.status === 403) throw new IkkeLoggetInd('Log ind igen.');
  if (!svar.ok) throw new Error(`Serveren svarede med fejl ${svar.status}.`);
  const data = await laesJson(svar);
  if (typeof data?.brugernavn !== 'string') throw new Error(FORKERT_SERVER);
  return data as Mig;
}

export type Lokation = { id: number; navn: string; by: string; adresse: string };

export async function hentLokationer(session: Session): Promise<Lokation[]> {
  let svar: Response;
  try {
    svar = await fetch(`${session.server}/api/lokationer/`, { headers: auth(session) });
  } catch {
    throw new IngenForbindelse('Ingen forbindelse til serveren.');
  }
  if (svar.status === 401 || svar.status === 403) throw new IkkeLoggetInd('Log ind igen.');
  if (!svar.ok) throw new Error(`Serveren svarede med fejl ${svar.status}.`);
  const data = await laesJson(svar);
  if (!Array.isArray(data)) throw new Error(FORKERT_SERVER);
  return data as Lokation[];
}
