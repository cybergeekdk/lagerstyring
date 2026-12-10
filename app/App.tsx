import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { hentGemtServer, hentSession, login, logud, Session, Vare } from './src/api';
import { useLager } from './src/lager';
import { Dashboard, Fane as FaneNavn } from './src/Dashboard';
import { Menu } from './src/Menu';
import { Rma } from './src/Rma';

const BAGGRUND = require('./assets/baggrund.jpg');

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    hentSession().then(setSession);
  }, []);

  // Stabil funktion, så synkronisering ikke startes forfra ved hver gentegning
  const logUd = useCallback(async () => {
    await logud();
    setSession(null);
  }, []);

  let indhold;
  if (session === undefined) {
    indhold = <ActivityIndicator style={{ flex: 1 }} />;
  } else if (session === null) {
    indhold = <LoginSkaerm onLogin={setSession} />;
  } else {
    indhold = <Hovedskaerm session={session} onLogud={logUd} />;
  }

  return (
    <ImageBackground source={BAGGRUND} style={{ flex: 1 }} resizeMode="cover">
      {/* Lyst slør over billedet, så tekst og lister er lette at læse */}
      <View
        style={[
          styles.rod,
          { backgroundColor: session ? 'rgba(255,255,255,0.86)' : 'transparent' },
        ]}
      >
        <StatusBar style="dark" />
        {indhold}
      </View>
    </ImageBackground>
  );
}

function LoginSkaerm({ onLogin }: { onLogin: (s: Session) => void }) {
  const [server, setServer] = useState('');
  const [brugernavn, setBrugernavn] = useState('');
  const [kodeord, setKodeord] = useState('');
  const [fejl, setFejl] = useState('');
  const [arbejder, setArbejder] = useState(false);

  useEffect(() => {
    hentGemtServer().then((s) => s && setServer(s));
  }, []);

  async function logInd() {
    setFejl('');
    setArbejder(true);
    try {
      onLogin(await login(server, brugernavn, kodeord));
    } catch (e) {
      setFejl((e as Error).message);
    } finally {
      setArbejder(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.login}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.loginKort}>
        <Text style={styles.titel}>Lagerstyring</Text>
        <Text style={styles.label}>Server</Text>
        <TextInput
          style={styles.felt}
          value={server}
          onChangeText={setServer}
          placeholder="fx 192.168.1.20:8000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Text style={styles.label}>Brugernavn</Text>
        <TextInput
          style={styles.felt}
          value={brugernavn}
          onChangeText={setBrugernavn}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Text style={styles.label}>Adgangskode</Text>
        <TextInput
          style={styles.felt}
          value={kodeord}
          onChangeText={setKodeord}
          secureTextEntry
          onSubmitEditing={logInd}
        />
        {fejl ? <Text style={styles.fejl}>{fejl}</Text> : null}
        <Knap
          tekst={arbejder ? 'Logger ind…' : 'Log ind'}
          onPress={logInd}
          deaktiveret={arbejder || !server || !brugernavn || !kodeord}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

type Resultat =
  | { type: 'vare'; vare: Vare }
  | { type: 'ukendt'; kode: string }
  | { type: 'taget'; vare: Vare; antal: number };

type Lager = ReturnType<typeof useLager>;

function Hovedskaerm({ session, onLogud }: { session: Session; onLogud: () => void }) {
  const lager = useLager(session, onLogud);
  const [fane, setFane] = useState<FaneNavn>('hjem');

  if (!lager.klar) return <ActivityIndicator style={{ flex: 1 }} />;

  return (
    <View style={{ flex: 1 }}>
      <Statuslinje lager={lager} />
      {lager.afviste.length > 0 && (
        <Pressable style={styles.afvist} onPress={lager.ryd}>
          <Text style={styles.afvistTitel}>Nogle udtag blev afvist af serveren:</Text>
          {lager.afviste.map((a, i) => (
            <Text key={i} style={styles.afvistTekst}>
              {a}
            </Text>
          ))}
          <Text style={styles.afvistLuk}>Tryk for at lukke</Text>
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        {fane === 'hjem' && <Dashboard session={session} lager={lager} onGaaTil={setFane} />}
        {fane === 'scan' && <ScanSkaerm lager={lager} />}
        {fane === 'varer' && <VareListe lager={lager} />}
        {fane === 'rma' && <Rma session={session} lager={lager} onLogud={onLogud} />}
        {fane === 'menu' && <Menu session={session} lager={lager} onLogud={onLogud} />}
      </View>
      <View style={styles.faner}>
        <Fane tekst="Hjem" aktiv={fane === 'hjem'} onPress={() => setFane('hjem')} />
        <Fane tekst="Scan" aktiv={fane === 'scan'} onPress={() => setFane('scan')} />
        <Fane
          tekst={`Varer (${lager.varer.length})`}
          aktiv={fane === 'varer'}
          onPress={() => setFane('varer')}
        />
        <Fane tekst="RMA" aktiv={fane === 'rma'} onPress={() => setFane('rma')} />
        <Fane tekst="Menu" aktiv={fane === 'menu'} onPress={() => setFane('menu')} />
      </View>
    </View>
  );
}

function Statuslinje({ lager }: { lager: Lager }) {
  let tekst: string;
  if (lager.synkroniserer) tekst = 'Henter varer…';
  else if (lager.offline) tekst = 'Ingen forbindelse – bruger gemte varer';
  else if (lager.synkroniseret) tekst = `Opdateret ${klokken(lager.synkroniseret)}`;
  else tekst = 'Ikke hentet endnu';
  if (lager.ventende) tekst += ` · ${lager.ventende} udtag venter`;
  if (lager.mitLagerNavn) tekst = `★ ${lager.mitLagerNavn} · ${tekst}`;

  return (
    <View style={styles.status}>
      <Pressable onPress={lager.synkroniser} style={{ flex: 1 }}>
        <Text style={[styles.statusTekst, lager.offline && { color: '#c62828' }]}>{tekst}</Text>
      </Pressable>
    </View>
  );
}

function klokken(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  const idag = new Date().toDateString() === d.toDateString();
  return idag
    ? `kl. ${p(d.getHours())}:${p(d.getMinutes())}`
    : `${d.getDate()}/${d.getMonth() + 1} kl. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function ScanSkaerm({ lager }: { lager: Lager }) {
  const [tilladelse, bedOmTilladelse] = useCameraPermissions();
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const laast = useRef(false);

  function scannet(data: string) {
    if (laast.current) return;
    laast.current = true;
    const vare = lager.find(data);
    setResultat(vare ? { type: 'vare', vare } : { type: 'ukendt', kode: data });
  }

  function scanIgen() {
    setResultat(null);
    laast.current = false;
  }

  if (!tilladelse) return <ActivityIndicator style={{ flex: 1 }} />;

  if (!tilladelse.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.tekst}>Appen skal bruge kameraet for at scanne QR-koder.</Text>
        <Knap tekst="Giv adgang til kamera" onPress={bedOmTilladelse} />
      </View>
    );
  }

  if (resultat?.type === 'vare') {
    // Vis altid det nyeste antal fra den lokale liste
    const vare = lager.find(resultat.vare.kode) ?? resultat.vare;
    return (
      <UdtagVisning
        vare={vare}
        mitLager={lager.mitLager}
        mitLagerNavn={lager.mitLagerNavn}
        onTag={async (antal) => {
          await lager.tag(vare, antal);
          setResultat({ type: 'taget', vare, antal });
        }}
        onAnnuller={scanIgen}
      />
    );
  }

  if (resultat) {
    return (
      <View style={styles.center}>
        {resultat.type === 'taget' ? (
          <>
            <Text style={styles.flueben}>✓</Text>
            <Text style={styles.varenavn}>
              {resultat.antal} × {resultat.vare.navn}
            </Text>
            <Text style={styles.tekst}>
              er registreret. Der er nu {lager.find(resultat.vare.kode)?.antal ?? '?'} tilbage.
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.varenavn}>Ukendt vare</Text>
            <Text style={styles.tekst}>
              Ingen vare har koden nedenfor. Hvis den lige er oprettet i admin, så tryk på linjen
              øverst for at hente varerne igen.
            </Text>
            <Text style={styles.kode}>{resultat.kode}</Text>
          </>
        )}
        <Knap tekst="Scan næste" onPress={scanIgen} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={(r) => scannet(r.data)}
      />
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.ramme} />
        <Text style={styles.overlayTekst}>Scan varen du tager fra hylden</Text>
      </View>
    </View>
  );
}

function UdtagVisning({
  vare,
  mitLager,
  mitLagerNavn,
  onTag,
  onAnnuller,
}: {
  vare: Vare;
  mitLager: number | null;
  mitLagerNavn: string | null;
  onTag: (antal: number) => void;
  onAnnuller: () => void;
}) {
  const [antal, setAntal] = useState(1);
  const [sender, setSender] = useState(false);
  const ingen = vare.antal <= 0;
  const forMange = antal > vare.antal;

  return (
    <View style={styles.center}>
      <Text style={styles.varenavn}>{vare.navn}</Text>
      {vare.lokation ? <Text style={styles.tekst}>Lager: {vare.lokation}</Text> : null}
      {mitLagerNavn && vare.lokation_id !== mitLager ? (
        <Text style={styles.advarsel}>
          Bemærk: varen hører til {vare.lokation || 'intet lager'}, ikke dit lager {mitLagerNavn}.
        </Text>
      ) : null}
      {vare.kategori ? <Text style={styles.tekst}>Kategori: {vare.kategori}</Text> : null}
      {vare.placering ? <Text style={styles.tekst}>Placering: {vare.placering}</Text> : null}
      {vare.serienr ? <Text style={styles.tekst}>Serienr.: {vare.serienr}</Text> : null}
      {vare.rmanr ? <Text style={styles.tekst}>RMA-nr.: {vare.rmanr}</Text> : null}
      <Text style={styles.antalLabel}>På lager</Text>
      <Text style={[styles.antal, ingen && { color: '#c62828' }]}>{vare.antal}</Text>
      {ingen ? (
        <Text style={styles.fejl}>Varen er ikke på lager.</Text>
      ) : (
        <>
          <Text style={styles.antalLabel}>Hvor mange tager du?</Text>
          <View style={styles.stepper}>
            <Pressable style={styles.stepKnap} onPress={() => setAntal((a) => Math.max(1, a - 1))}>
              <Text style={styles.stepTekst}>−</Text>
            </Pressable>
            <Text style={styles.stepAntal}>{antal}</Text>
            <Pressable
              style={styles.stepKnap}
              onPress={() => setAntal((a) => Math.min(vare.antal, a + 1))}
            >
              <Text style={styles.stepTekst}>+</Text>
            </Pressable>
          </View>
          <Knap
            tekst={`Tag ${antal} stk.`}
            onPress={() => {
              setSender(true);
              onTag(antal);
            }}
            deaktiveret={forMange || sender}
          />
        </>
      )}
      <Pressable onPress={onAnnuller} style={{ marginTop: 16, padding: 8 }}>
        <Text style={styles.logudTekst}>{ingen ? 'Scan næste' : 'Annullér'}</Text>
      </Pressable>
    </View>
  );
}

const UDEN_KATEGORI = 'Uden kategori';

function VareListe({ lager }: { lager: Lager }) {
  const [soeg, setSoeg] = useState('');
  const [kategori, setKategori] = useState<string | null>(null);
  // Starter på "mit lager", hvis der er valgt et
  const [lokation, setLokation] = useState<number | null>(lager.mitLager);
  const q = soeg.trim().toLowerCase();

  // Lagre der kan vælges: aktive lagre plus lagre som varer stadig ligger på
  const lagre = new Map<number, string>();
  for (const l of lager.lokationer) lagre.set(l.id, l.navn);
  for (const v of lager.varer)
    if (v.lokation_id && v.lokation) lagre.set(v.lokation_id, v.lokation);
  const lagerListe = Array.from(lagre.entries()).sort((a, b) => a[1].localeCompare(b[1], 'da'));

  const paaLager =
    lokation === null ? lager.varer : lager.varer.filter((v) => v.lokation_id === lokation);
  const kategorier = Array.from(new Set(paaLager.map((v) => v.kategori || UDEN_KATEGORI))).sort(
    (a, b) => (a === UDEN_KATEGORI ? 1 : b === UDEN_KATEGORI ? -1 : a.localeCompare(b, 'da')),
  );
  const iKategori = kategori
    ? paaLager.filter((v) => (v.kategori || UDEN_KATEGORI) === kategori)
    : paaLager;
  const data = q
    ? iKategori.filter(
        (v) =>
          v.navn.toLowerCase().includes(q) ||
          (v.kategori ?? '').toLowerCase().includes(q) ||
          (v.lokation ?? '').toLowerCase().includes(q) ||
          v.kode.toLowerCase().includes(q) ||
          v.placering.toLowerCase().includes(q) ||
          (v.serienr ?? '').toLowerCase().includes(q) ||
          (v.rmanr ?? '').toLowerCase().includes(q),
      )
    : iKategori;

  return (
    <View style={{ flex: 1 }}>
      {lagerListe.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}
        >
          {[[null, 'Alle lagre'] as const, ...lagerListe].map(([id, navn]) => (
            <Pressable
              key={id ?? '__alle'}
              onPress={() => {
                setLokation(id);
                setKategori(null);
              }}
              style={[styles.chip, styles.lagerChip, lokation === id && styles.lagerChipAktiv]}
            >
              <Text style={[styles.chipTekst, lokation === id && styles.chipTekstAktiv]}>
                {id !== null && id === lager.mitLager ? `★ ${navn}` : navn}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {kategorier.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}
        >
          {[null, ...kategorier].map((k) => (
            <Pressable
              key={k ?? '__alle'}
              onPress={() => setKategori(k)}
              style={[styles.chip, kategori === k && styles.chipAktiv]}
            >
              <Text style={[styles.chipTekst, kategori === k && styles.chipTekstAktiv]}>
                {k ?? 'Alle'}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <TextInput
        style={[styles.felt, { margin: 12, marginBottom: 4 }]}
        value={soeg}
        onChangeText={setSoeg}
        placeholder="Søg på navn, kode, placering, serienr. eller RMA-nr."
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      <FlatList
        data={data}
        keyExtractor={(v) => String(v.id)}
        refreshControl={
          <RefreshControl refreshing={lager.synkroniserer} onRefresh={lager.synkroniser} />
        }
        ListEmptyComponent={
          <Text style={[styles.tekst, { marginTop: 32, color: '#777' }]}>
            {q || kategori || lokation !== null
              ? 'Ingen varer matcher.'
              : 'Ingen varer endnu. Træk ned for at hente.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.raekke}>
            <View style={{ flex: 1 }}>
              <Text style={styles.raekkeNavn}>{item.navn}</Text>
              <Text style={styles.raekkeInfo}>
                {lokation === null && item.lokation ? `${item.lokation} · ` : ''}
                {item.kategori ? `${item.kategori} · ` : ''}
                {item.placering ? `${item.placering} · ` : ''}
                {item.serienr ? `Serienr. ${item.serienr} · ` : ''}
                {item.rmanr ? `RMA-nr. ${item.rmanr} · ` : ''}
                {item.kode}
              </Text>
            </View>
            <Text style={[styles.raekkeAntal, item.antal <= 0 && { color: '#c62828' }]}>
              {item.antal}
            </Text>
          </View>
        )}
      />
    </View>
  );
}

function Fane({ tekst, aktiv, onPress }: { tekst: string; aktiv: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.fane} onPress={onPress}>
      <Text style={[styles.faneTekst, aktiv && styles.faneAktiv]}>{tekst}</Text>
    </Pressable>
  );
}

function Knap({
  tekst,
  onPress,
  deaktiveret,
}: {
  tekst: string;
  onPress: () => void;
  deaktiveret?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={deaktiveret}
      style={({ pressed }) => [styles.knap, (pressed || deaktiveret) && { opacity: 0.6 }]}
    >
      <Text style={styles.knapTekst}>{tekst}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rod: { flex: 1, paddingTop: Platform.OS === 'ios' ? 50 : 30 },
  login: { flex: 1, padding: 24, justifyContent: 'center' },
  loginKort: {
    backgroundColor: 'rgba(255,255,255,0.93)',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  titel: { fontSize: 32, fontWeight: '700', marginBottom: 32, textAlign: 'center' },
  label: { fontSize: 14, color: '#555', marginBottom: 4 },
  felt: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    fontSize: 17,
    marginBottom: 16,
  },
  fejl: { color: '#c62828', fontSize: 16, marginBottom: 16, textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  tekst: { fontSize: 17, textAlign: 'center', marginBottom: 12 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ramme: { width: 240, height: 240, borderWidth: 3, borderColor: '#fff', borderRadius: 16 },
  overlayTekst: {
    marginTop: 24,
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    overflow: 'hidden',
  },
  varenavn: { fontSize: 28, fontWeight: '700', textAlign: 'center', marginBottom: 24 },
  antalLabel: { fontSize: 16, color: '#555' },
  antal: { fontSize: 72, fontWeight: '800', color: '#2e7d32', marginBottom: 16 },
  beskrivelse: { fontSize: 15, color: '#444', textAlign: 'center', marginBottom: 12 },
  kode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#888',
    marginBottom: 32,
  },
  knap: {
    backgroundColor: '#1565c0',
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 10,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  knapTekst: { color: '#fff', fontSize: 18, fontWeight: '600' },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#ccc',
  },
  statusTekst: { fontSize: 14, color: '#555' },
  afvist: { backgroundColor: '#fdecea', padding: 12 },
  afvistTitel: { fontWeight: '700', color: '#c62828', marginBottom: 4 },
  afvistTekst: { color: '#c62828' },
  afvistLuk: { color: '#777', marginTop: 4, fontSize: 12 },
  faner: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#ccc',
    paddingBottom: Platform.OS === 'ios' ? 24 : 8,
  },
  fane: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  faneTekst: { fontSize: 15, color: '#777' },
  faneAktiv: { color: '#1565c0', fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', marginVertical: 16 },
  stepKnap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#e3f2fd',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTekst: { fontSize: 32, color: '#1565c0', fontWeight: '600' },
  stepAntal: { fontSize: 36, fontWeight: '700', minWidth: 80, textAlign: 'center' },
  chips: { flexGrow: 0, marginTop: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#eee',
  },
  chipAktiv: { backgroundColor: '#1565c0' },
  lagerChip: { backgroundColor: '#e8eef5', borderWidth: 1, borderColor: '#b8c8da' },
  lagerChipAktiv: { backgroundColor: '#2e5f8a', borderColor: '#2e5f8a' },
  advarsel: {
    backgroundColor: '#fff3e0',
    color: '#8a4b00',
    padding: 10,
    borderRadius: 8,
    textAlign: 'center',
    marginBottom: 12,
    overflow: 'hidden',
  },
  chipTekst: { fontSize: 15, color: '#333' },
  chipTekstAktiv: { color: '#fff', fontWeight: '600' },
  flueben: { fontSize: 72, color: '#2e7d32' },
  raekke: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#ddd',
  },
  raekkeNavn: { fontSize: 17, fontWeight: '600' },
  raekkeInfo: { fontSize: 13, color: '#777', marginTop: 2 },
  raekkeAntal: { fontSize: 22, fontWeight: '700', color: '#2e7d32', marginLeft: 12 },
  logudTekst: { color: '#1565c0', fontSize: 16 },
});
