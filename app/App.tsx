import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  hentGemtServer,
  hentSession,
  IkkeLoggetInd,
  login,
  logud,
  Session,
  slaaOp,
  Vare,
} from './src/api';

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    hentSession().then(setSession);
  }, []);

  let indhold;
  if (session === undefined) {
    indhold = <ActivityIndicator style={{ flex: 1 }} />;
  } else if (session === null) {
    indhold = <LoginSkaerm onLogin={setSession} />;
  } else {
    indhold = (
      <ScanSkaerm
        session={session}
        onLogud={async () => {
          await logud();
          setSession(null);
        }}
      />
    );
  }

  return (
    <View style={styles.rod}>
      <StatusBar style="dark" />
      {indhold}
    </View>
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
    </KeyboardAvoidingView>
  );
}

type Resultat =
  | { type: 'vare'; vare: Vare }
  | { type: 'ukendt'; kode: string }
  | { type: 'fejl'; besked: string };

function ScanSkaerm({ session, onLogud }: { session: Session; onLogud: () => void }) {
  const [tilladelse, bedOmTilladelse] = useCameraPermissions();
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [henter, setHenter] = useState(false);
  const laast = useRef(false);

  async function scannet(data: string) {
    if (laast.current) return;
    laast.current = true;
    setHenter(true);
    try {
      const vare = await slaaOp(session, data);
      setResultat(vare ? { type: 'vare', vare } : { type: 'ukendt', kode: data });
    } catch (e) {
      if (e instanceof IkkeLoggetInd) {
        onLogud();
        return;
      }
      setResultat({ type: 'fejl', besked: (e as Error).message });
    } finally {
      setHenter(false);
    }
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

  return (
    <View style={{ flex: 1 }}>
      {resultat === null ? (
        <View style={{ flex: 1 }}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={henter ? undefined : (r) => scannet(r.data)}
          />
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.ramme} />
            <Text style={styles.overlayTekst}>
              {henter ? 'Slår op…' : 'Peg kameraet mod en QR-kode'}
            </Text>
          </View>
        </View>
      ) : (
        <ResultatVisning resultat={resultat} onScanIgen={scanIgen} />
      )}
      <Pressable style={styles.logud} onPress={onLogud}>
        <Text style={styles.logudTekst}>Log ud</Text>
      </Pressable>
    </View>
  );
}

function ResultatVisning({
  resultat,
  onScanIgen,
}: {
  resultat: Resultat;
  onScanIgen: () => void;
}) {
  return (
    <View style={styles.center}>
      {resultat.type === 'vare' && (
        <>
          <Text style={styles.varenavn}>{resultat.vare.navn}</Text>
          <Text style={styles.antalLabel}>På lager</Text>
          <Text style={[styles.antal, resultat.vare.antal <= 0 && { color: '#c62828' }]}>
            {resultat.vare.antal}
          </Text>
          {resultat.vare.placering ? (
            <Text style={styles.tekst}>Placering: {resultat.vare.placering}</Text>
          ) : null}
          {resultat.vare.beskrivelse ? (
            <Text style={styles.beskrivelse}>{resultat.vare.beskrivelse}</Text>
          ) : null}
          <Text style={styles.kode}>{resultat.vare.kode}</Text>
        </>
      )}
      {resultat.type === 'ukendt' && (
        <>
          <Text style={styles.varenavn}>Ukendt vare</Text>
          <Text style={styles.tekst}>Ingen vare har koden:</Text>
          <Text style={styles.kode}>{resultat.kode}</Text>
        </>
      )}
      {resultat.type === 'fejl' && (
        <>
          <Text style={styles.varenavn}>Der skete en fejl</Text>
          <Text style={styles.fejl}>{resultat.besked}</Text>
        </>
      )}
      <Knap tekst="Scan næste" onPress={onScanIgen} />
    </View>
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
      style={({ pressed }) => [
        styles.knap,
        (pressed || deaktiveret) && { opacity: 0.6 },
      ]}
    >
      <Text style={styles.knapTekst}>{tekst}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rod: { flex: 1, backgroundColor: '#fff', paddingTop: Platform.OS === 'ios' ? 50 : 30 },
  login: { flex: 1, padding: 24, justifyContent: 'center' },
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
  kode: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: '#888', marginBottom: 32 },
  knap: {
    backgroundColor: '#1565c0',
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 10,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  knapTekst: { color: '#fff', fontSize: 18, fontWeight: '600' },
  logud: { position: 'absolute', top: 8, right: 16, padding: 8 },
  logudTekst: { color: '#1565c0', fontSize: 16 },
});
