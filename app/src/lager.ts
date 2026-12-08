/**
 * Lokal kopi af alle varer på telefonen, plus en kø af udtag der venter på at
 * blive sendt til serveren. Det betyder at scanning og udtag også virker uden net.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  hentAlleVarer,
  hentLokationer,
  Lokation,
  IkkeLoggetInd,
  IngenForbindelse,
  sendUdtag,
  Session,
  UdtagData,
  Vare,
} from './api';

const VARER_KEY = 'lager.varer';
const KOE_KEY = 'lager.koe';
const SYNK_KEY = 'lager.synkroniseret';
const LOK_KEY = 'lager.lokationer';
const MIT_LAGER_KEY = 'lager.mitLager';
const INTERVAL_MS = 60_000;

export type VentendeUdtag = UdtagData & { navn: string };

type Gemt = {
  varer: Vare[];
  koe: VentendeUdtag[];
  synkroniseret: string | null;
  lokationer: Lokation[];
  mitLager: number | null;
};

async function laes(): Promise<Gemt> {
  const [v, k, s, l, m] = await Promise.all([
    AsyncStorage.getItem(VARER_KEY),
    AsyncStorage.getItem(KOE_KEY),
    AsyncStorage.getItem(SYNK_KEY),
    AsyncStorage.getItem(LOK_KEY),
    AsyncStorage.getItem(MIT_LAGER_KEY),
  ]);
  return {
    varer: v ? JSON.parse(v) : [],
    koe: k ? JSON.parse(k) : [],
    synkroniseret: s,
    lokationer: l ? JSON.parse(l) : [],
    mitLager: m ? Number(m) : null,
  };
}

/** Varer som de ser ud, når ventende udtag er trukket fra. */
function medKoe(varer: Vare[], koe: VentendeUdtag[]): Vare[] {
  if (!koe.length) return varer;
  const fra = new Map<string, number>();
  for (const u of koe) {
    const k = u.kode.toUpperCase();
    fra.set(k, (fra.get(k) ?? 0) + u.antal);
  }
  return varer.map((v) => {
    const n = fra.get(v.kode.toUpperCase());
    return n ? { ...v, antal: v.antal - n } : v;
  });
}

export function useLager(session: Session, onLogud: () => void) {
  const [serverVarer, setServerVarer] = useState<Vare[]>([]);
  const [koe, setKoe] = useState<VentendeUdtag[]>([]);
  const [synkroniseret, setSynkroniseret] = useState<string | null>(null);
  const [synkroniserer, setSynkroniserer] = useState(false);
  const [offline, setOffline] = useState(false);
  const [afviste, setAfviste] = useState<string[]>([]);
  const [klar, setKlar] = useState(false);
  const [lokationer, setLokationer] = useState<Lokation[]>([]);
  const [mitLager, setMitLagerState] = useState<number | null>(null);
  const koeRef = useRef<VentendeUdtag[]>([]);
  const igang = useRef(false);

  const gemKoe = useCallback(async (ny: VentendeUdtag[]) => {
    koeRef.current = ny;
    setKoe(ny);
    await AsyncStorage.setItem(KOE_KEY, JSON.stringify(ny));
  }, []);

  const synkroniser = useCallback(async () => {
    if (igang.current) return;
    igang.current = true;
    setSynkroniserer(true);
    try {
      // 1. Send ventende udtag, ældste først
      const nyeAfviste: string[] = [];
      while (koeRef.current.length) {
        const [u, ...rest] = koeRef.current;
        const svar = await sendUdtag(session, u);
        if (!svar.ok) nyeAfviste.push(`${u.antal} × ${u.navn}: ${svar.besked}`);
        await gemKoe(rest);
      }
      if (nyeAfviste.length) setAfviste((a) => [...a, ...nyeAfviste]);

      // 2. Hent alle varer
      const [varer, lok] = await Promise.all([hentAlleVarer(session), hentLokationer(session)]);
      const nu = new Date().toISOString();
      setServerVarer(varer);
      setLokationer(lok);
      setSynkroniseret(nu);
      setOffline(false);
      await AsyncStorage.multiSet([
        [VARER_KEY, JSON.stringify(varer)],
        [SYNK_KEY, nu],
        [LOK_KEY, JSON.stringify(lok)],
      ]);
    } catch (e) {
      if (e instanceof IkkeLoggetInd) onLogud();
      else if (e instanceof IngenForbindelse) setOffline(true);
      else setAfviste((a) => [...a, (e as Error).message]);
    } finally {
      igang.current = false;
      setSynkroniserer(false);
    }
  }, [session, gemKoe, onLogud]);

  // Indlæs lokal kopi, synkronisér ved start, hvert minut og når appen åbnes igen
  useEffect(() => {
    let aktiv = true;
    laes().then((g) => {
      if (!aktiv) return;
      setServerVarer(g.varer);
      koeRef.current = g.koe;
      setKoe(g.koe);
      setSynkroniseret(g.synkroniseret);
      setLokationer(g.lokationer);
      setMitLagerState(g.mitLager);
      setKlar(true);
      synkroniser();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') synkroniser();
    }, INTERVAL_MS);
    const lytter = AppState.addEventListener('change', (s) => {
      if (s === 'active') synkroniser();
    });
    return () => {
      aktiv = false;
      clearInterval(timer);
      lytter.remove();
    };
  }, [synkroniser]);

  const varer = medKoe(serverVarer, koe);

  const find = useCallback(
    (kode: string) => varer.find((v) => v.kode.toUpperCase() === kode.trim().toUpperCase()),
    [varer],
  );

  const tag = useCallback(
    async (vare: Vare, antal: number) => {
      const u: VentendeUdtag = {
        klient_id: Crypto.randomUUID(),
        kode: vare.kode,
        antal,
        tidspunkt: new Date().toISOString(),
        navn: vare.navn,
      };
      await gemKoe([...koeRef.current, u]);
      synkroniser();
    },
    [gemKoe, synkroniser],
  );

  const setMitLager = useCallback(async (id: number | null) => {
    setMitLagerState(id);
    if (id === null) await AsyncStorage.removeItem(MIT_LAGER_KEY);
    else await AsyncStorage.setItem(MIT_LAGER_KEY, String(id));
  }, []);

  // Navnet på mit lager (findes også hvis lageret er lukket, så længe varer peger på det)
  const mitLagerNavn =
    mitLager === null
      ? null
      : (lokationer.find((l) => l.id === mitLager)?.navn ??
        serverVarer.find((v) => v.lokation_id === mitLager)?.lokation ??
        null);

  return {
    klar,
    lokationer,
    mitLager,
    mitLagerNavn,
    setMitLager,
    varer,
    ventende: koe.length,
    synkroniseret,
    synkroniserer,
    offline,
    afviste,
    ryd: () => setAfviste([]),
    synkroniser,
    find,
    tag,
  };
}
