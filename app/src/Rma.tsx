/**
 * RMA-sager: fejlmeld defekte varer, der skal retur.
 * En sag har et sted (hvor fejlen er sket), en beskrivelse og en eller flere varer.
 * Varer kan scannes, søges frem fra lageret eller skrives ind som fritekst.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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

import {
  hentRmaSager,
  IkkeLoggetInd,
  IngenForbindelse,
  opretRmaSag,
  RmaSag,
  Session,
  Vare,
} from './api';
import { useLager } from './lager';

type Lager = ReturnType<typeof useLager>;

type Linje = {
  key: string;
  kode: string; // tom for produkter der ikke findes på lageret
  navn: string;
  serienr: string;
  antal: number;
};

const BLAA = '#1565c0';
const ROED = '#c62828';

export function Rma({
  session,
  lager,
  onLogud,
}: {
  session: Session;
  lager: Lager;
  onLogud: () => void;
}) {
  const [side, setSide] = useState<'liste' | 'ny'>('liste');
  const [oprettet, setOprettet] = useState<RmaSag | null>(null);

  if (side === 'ny') {
    return (
      <NyRmaSag
        session={session}
        lager={lager}
        onLogud={onLogud}
        onAnnuller={() => setSide('liste')}
        onOprettet={(sag) => {
          setOprettet(sag);
          setSide('liste');
        }}
      />
    );
  }
  return (
    <RmaListe
      session={session}
      onLogud={onLogud}
      oprettet={oprettet}
      onNy={() => {
        setOprettet(null);
        setSide('ny');
      }}
    />
  );
}

function RmaListe({
  session,
  onLogud,
  oprettet,
  onNy,
}: {
  session: Session;
  onLogud: () => void;
  oprettet: RmaSag | null;
  onNy: () => void;
}) {
  const [sager, setSager] = useState<RmaSag[] | null>(null);
  const [henter, setHenter] = useState(false);
  const [fejl, setFejl] = useState('');
  const [aaben, setAaben] = useState<number | null>(null);

  const hent = useCallback(async () => {
    setHenter(true);
    setFejl('');
    try {
      setSager(await hentRmaSager(session));
    } catch (e) {
      if (e instanceof IkkeLoggetInd) onLogud();
      setFejl((e as Error).message);
    } finally {
      setHenter(false);
    }
  }, [session, onLogud]);

  useEffect(() => {
    hent();
  }, [hent]);

  return (
    <FlatList
      data={sager ?? []}
      keyExtractor={(s) => String(s.id)}
      contentContainerStyle={s.indhold}
      refreshControl={<RefreshControl refreshing={henter} onRefresh={hent} />}
      ListHeaderComponent={
        <>
          <Text style={s.titel}>RMA-sager</Text>
          <Text style={s.undertitel}>Fejlmeld defekte varer, der skal retur.</Text>
          {oprettet && (
            <View style={s.kvittering}>
              <Text style={s.kvitteringTitel}>✓ {oprettet.nummer} er oprettet</Text>
              <Text style={s.kvitteringTekst}>
                {oprettet.linjer.length} {oprettet.linjer.length === 1 ? 'vare' : 'varer'} ·{' '}
                {oprettet.sted}
              </Text>
            </View>
          )}
          <Pressable
            onPress={onNy}
            style={({ pressed }) => [s.storKnap, pressed && { opacity: 0.8 }]}
          >
            <Text style={s.storKnapTekst}>+ Ny RMA-sag</Text>
          </Pressable>
          {fejl ? <Text style={s.fejl}>{fejl}</Text> : null}
          {sager && sager.length > 0 && <Text style={s.sektion}>Dine sager</Text>}
        </>
      }
      ListEmptyComponent={
        sager ? (
          <Text style={s.tom}>Du har ikke oprettet nogen RMA-sager endnu.</Text>
        ) : henter ? (
          <ActivityIndicator style={{ marginTop: 24 }} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => setAaben(aaben === item.id ? null : item.id)}
          style={s.sag}
        >
          <View style={s.sagTop}>
            <Text style={s.sagNummer}>{item.nummer}</Text>
            <StatusChip status={item.status} tekst={item.status_tekst} />
          </View>
          <Text style={s.sagSted}>{item.sted}</Text>
          <Text style={s.under}>
            {dato(item.oprettet)}
            {item.lokation ? ` · ${item.lokation}` : ''}
            {item.leverandoer_rmanr ? ` · Lev. RMA ${item.leverandoer_rmanr}` : ''}
          </Text>
          {item.linjer.map((l, i) => (
            <Text key={i} style={s.sagLinje}>
              {l.antal} × {l.produktnavn}
              {l.serienr ? `  (SN ${l.serienr})` : ''}
            </Text>
          ))}
          {aaben === item.id ? (
            <Text style={s.sagBeskrivelse}>{item.beskrivelse}</Text>
          ) : null}
        </Pressable>
      )}
    />
  );
}

function StatusChip({ status, tekst }: { status: RmaSag['status']; tekst: string }) {
  const farver = {
    ny: ['#fff3e0', '#b45309'],
    sendt: ['#e3f2fd', BLAA],
    afsluttet: ['#e8f5e9', '#2e7d32'],
  }[status] ?? ['#eee', '#555'];
  return (
    <Text style={[s.chip, { backgroundColor: farver[0], color: farver[1] }]}>{tekst}</Text>
  );
}

function NyRmaSag({
  session,
  lager,
  onLogud,
  onAnnuller,
  onOprettet,
}: {
  session: Session;
  lager: Lager;
  onLogud: () => void;
  onAnnuller: () => void;
  onOprettet: (sag: RmaSag) => void;
}) {
  const [sted, setSted] = useState('');
  const [lokation, setLokation] = useState<number | null>(lager.mitLager);
  const [beskrivelse, setBeskrivelse] = useState('');
  const [linjer, setLinjer] = useState<Linje[]>([]);
  const [tilstand, setTilstand] = useState<'form' | 'scan' | 'soeg'>('form');
  const [fejl, setFejl] = useState('');
  const [sender, setSender] = useState(false);
  // Samme id ved gentagne forsøg, så sagen ikke oprettes to gange
  const klientId = useRef(Crypto.randomUUID());

  function tilfoejVare(v: Vare) {
    setLinjer((ls) => {
      // Samme vare uden serienr. tælles op; med serienr. bliver det en ny linje
      const i = ls.findIndex((l) => l.kode === v.kode && !l.serienr);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, antal: l.antal + 1 } : l));
      return [...ls, { key: Crypto.randomUUID(), kode: v.kode, navn: v.navn, serienr: '', antal: 1 }];
    });
  }

  function tilfoejFritekst() {
    setLinjer((ls) => [...ls, { key: Crypto.randomUUID(), kode: '', navn: '', serienr: '', antal: 1 }]);
  }

  function ret(key: string, ændring: Partial<Linje>) {
    setLinjer((ls) => ls.map((l) => (l.key === key ? { ...l, ...ændring } : l)));
  }

  const mangler = !sted.trim()
    ? 'Skriv hvor fejlen er sket.'
    : !beskrivelse.trim()
      ? 'Beskriv fejlen.'
      : linjer.length === 0
        ? 'Tilføj mindst én vare.'
        : linjer.some((l) => !l.navn.trim())
          ? 'Skriv et produktnavn på alle varer.'
          : '';

  async function send() {
    if (mangler) {
      setFejl(mangler);
      return;
    }
    setFejl('');
    setSender(true);
    try {
      const sag = await opretRmaSag(session, {
        klient_id: klientId.current,
        sted: sted.trim(),
        lokation_id: lokation,
        beskrivelse: beskrivelse.trim(),
        linjer: linjer.map((l) => ({
          kode: l.kode || undefined,
          produktnavn: l.navn.trim(),
          serienr: l.serienr.trim(),
          antal: l.antal,
        })),
      });
      onOprettet(sag);
    } catch (e) {
      if (e instanceof IkkeLoggetInd) onLogud();
      setFejl(
        e instanceof IngenForbindelse
          ? 'Ingen forbindelse til serveren. Sagen er ikke sendt endnu: prøv igen, når der er net.'
          : (e as Error).message,
      );
    } finally {
      setSender(false);
    }
  }

  if (tilstand === 'scan') {
    return <RmaScanner lager={lager} onVare={tilfoejVare} onFaerdig={() => setTilstand('form')} />;
  }
  if (tilstand === 'soeg') {
    return (
      <VareSoeg
        lager={lager}
        onVaelg={(v) => {
          tilfoejVare(v);
          setTilstand('form');
        }}
        onTilbage={() => setTilstand('form')}
      />
    );
  }

  // Aktive lagre plus det valgte (hvis det er lukket siden)
  const lagre = lager.lokationer.map((l) => [l.id, l.navn] as const);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={s.indhold} keyboardShouldPersistTaps="handled">
        <View style={s.formTop}>
          <Pressable onPress={onAnnuller} hitSlop={12}>
            <Text style={s.link}>‹ Annullér</Text>
          </Pressable>
        </View>
        <Text style={s.titel}>Ny RMA-sag</Text>

        <Text style={s.label}>Hvor er fejlen sket?</Text>
        <TextInput
          style={s.felt}
          value={sted}
          onChangeText={setSted}
          placeholder="Fx Fredericia st., sporskifte 12"
          returnKeyType="next"
        />

        {lagre.length > 0 && (
          <>
            <Text style={s.label}>Lager</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingBottom: 16 }}
            >
              {[[null, 'Intet'] as const, ...lagre].map(([id, navn]) => (
                <Pressable
                  key={id ?? '__ingen'}
                  onPress={() => setLokation(id)}
                  style={[s.lagerChip, lokation === id && s.lagerChipAktiv]}
                >
                  <Text style={[s.lagerChipTekst, lokation === id && { color: '#fff' }]}>
                    {id !== null && id === lager.mitLager ? `★ ${navn}` : navn}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}

        <Text style={s.label}>Beskrivelse af fejlen</Text>
        <TextInput
          style={[s.felt, s.flerlinjet]}
          value={beskrivelse}
          onChangeText={setBeskrivelse}
          placeholder="Hvad sker der? Hvornår opstod fejlen? Hvad er prøvet?"
          multiline
          textAlignVertical="top"
        />

        <Text style={s.sektion}>Varer på sagen</Text>
        {linjer.length === 0 && (
          <Text style={s.tomLinjer}>Scan eller søg de defekte varer frem.</Text>
        )}
        {linjer.map((l) => (
          <View key={l.key} style={s.linje}>
            <View style={s.linjeTop}>
              {l.kode ? (
                <View style={{ flex: 1 }}>
                  <Text style={s.linjeNavn}>{l.navn}</Text>
                  <Text style={s.under}>{l.kode}</Text>
                </View>
              ) : (
                <TextInput
                  style={[s.felt, { flex: 1, marginBottom: 0 }]}
                  value={l.navn}
                  onChangeText={(t) => ret(l.key, { navn: t })}
                  placeholder="Produktnavn"
                  autoFocus
                />
              )}
              <Pressable
                onPress={() => setLinjer((ls) => ls.filter((x) => x.key !== l.key))}
                hitSlop={10}
                style={s.fjern}
              >
                <Text style={s.fjernTekst}>✕</Text>
              </Pressable>
            </View>
            <View style={s.linjeBund}>
              <TextInput
                style={[s.felt, s.serienr]}
                value={l.serienr}
                onChangeText={(t) => ret(l.key, { serienr: t })}
                placeholder="Serienr. (valgfrit)"
                autoCapitalize="characters"
                autoCorrect={false}
              />
              <View style={s.stepper}>
                <Pressable
                  style={s.stepKnap}
                  onPress={() => ret(l.key, { antal: Math.max(1, l.antal - 1) })}
                >
                  <Text style={s.stepTekst}>−</Text>
                </Pressable>
                <Text style={s.stepAntal}>{l.antal}</Text>
                <Pressable style={s.stepKnap} onPress={() => ret(l.key, { antal: l.antal + 1 })}>
                  <Text style={s.stepTekst}>+</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ))}

        <View style={s.tilfoejRaekke}>
          <LilleKnap tekst="▣ Scan" onPress={() => setTilstand('scan')} />
          <LilleKnap tekst="⌕ Søg vare" onPress={() => setTilstand('soeg')} />
          <LilleKnap tekst="+ Andet" onPress={tilfoejFritekst} />
        </View>

        {fejl ? <Text style={s.fejl}>{fejl}</Text> : null}
        <Pressable
          onPress={send}
          disabled={sender}
          style={({ pressed }) => [s.storKnap, (pressed || sender) && { opacity: 0.7 }]}
        >
          <Text style={s.storKnapTekst}>{sender ? 'Sender…' : 'Opret RMA-sag'}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function RmaScanner({
  lager,
  onVare,
  onFaerdig,
}: {
  lager: Lager;
  onVare: (v: Vare) => void;
  onFaerdig: () => void;
}) {
  const [tilladelse, bedOmTilladelse] = useCameraPermissions();
  const [besked, setBesked] = useState('Scan de defekte varer');
  const [antal, setAntal] = useState(0);
  // Samme kode ignoreres et par sekunder, så én scanning ikke tæller flere gange
  const sidst = useRef({ kode: '', tid: 0 });

  function scannet(data: string) {
    const nu = Date.now();
    if (data === sidst.current.kode && nu - sidst.current.tid < 2500) return;
    sidst.current = { kode: data, tid: nu };
    const vare = lager.find(data);
    if (vare) {
      onVare(vare);
      setAntal((n) => n + 1);
      setBesked(`✓ ${vare.navn} tilføjet`);
    } else {
      setBesked(`Ukendt kode: ${data}`);
    }
  }

  if (!tilladelse) return <ActivityIndicator style={{ flex: 1 }} />;
  if (!tilladelse.granted) {
    return (
      <View style={s.center}>
        <Text style={s.undertitel}>Appen skal bruge kameraet for at scanne QR-koder.</Text>
        <LilleKnap tekst="Giv adgang til kamera" onPress={bedOmTilladelse} />
        <Pressable onPress={onFaerdig} style={{ marginTop: 16 }}>
          <Text style={s.link}>Tilbage</Text>
        </Pressable>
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
      <View style={s.overlay} pointerEvents="box-none">
        <View style={s.ramme} pointerEvents="none" />
        <Text style={s.overlayTekst}>{besked}</Text>
        <Pressable onPress={onFaerdig} style={s.faerdigKnap}>
          <Text style={s.storKnapTekst}>
            {antal ? `Færdig (${antal} scannet)` : 'Tilbage til sagen'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function VareSoeg({
  lager,
  onVaelg,
  onTilbage,
}: {
  lager: Lager;
  onVaelg: (v: Vare) => void;
  onTilbage: () => void;
}) {
  const [soeg, setSoeg] = useState('');
  const q = soeg.trim().toLowerCase();
  const data = (
    q
      ? lager.varer.filter(
          (v) =>
            v.navn.toLowerCase().includes(q) ||
            v.kode.toLowerCase().includes(q) ||
            (v.serienr ?? '').toLowerCase().includes(q) ||
            (v.kategori ?? '').toLowerCase().includes(q),
        )
      : lager.varer
  ).slice(0, 100);

  return (
    <View style={{ flex: 1 }}>
      <View style={[s.formTop, { paddingHorizontal: 16, paddingTop: 12 }]}>
        <Pressable onPress={onTilbage} hitSlop={12}>
          <Text style={s.link}>‹ Tilbage til sagen</Text>
        </Pressable>
      </View>
      <TextInput
        style={[s.felt, { marginHorizontal: 16, marginTop: 8 }]}
        value={soeg}
        onChangeText={setSoeg}
        placeholder="Søg på navn, kode eller serienr."
        autoFocus
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      <FlatList
        data={data}
        keyExtractor={(v) => String(v.id)}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={s.tom}>Ingen varer matcher.</Text>}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => onVaelg(item)}
            style={({ pressed }) => [s.soegRaekke, pressed && { backgroundColor: '#e3f2fd' }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.linjeNavn}>{item.navn}</Text>
              <Text style={s.under}>
                {[item.lokation, item.placering, item.kode].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={s.plus}>+</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

function LilleKnap({ tekst, onPress }: { tekst: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.lilleKnap, pressed && { opacity: 0.7 }]}
    >
      <Text style={s.lilleKnapTekst}>{tekst}</Text>
    </Pressable>
  );
}

function dato(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} kl. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const s = StyleSheet.create({
  indhold: { padding: 16, paddingBottom: 40 },
  titel: { fontSize: 30, fontWeight: '700' },
  undertitel: { fontSize: 15, color: '#555', marginTop: 4, marginBottom: 16, textAlign: 'left' },
  sektion: { fontSize: 18, fontWeight: '700', marginTop: 12, marginBottom: 8 },
  tom: { textAlign: 'center', color: '#777', marginTop: 24, fontSize: 15 },
  fejl: { color: ROED, fontSize: 15, marginVertical: 12, textAlign: 'center' },
  link: { color: BLAA, fontSize: 17 },
  label: { fontSize: 14, color: '#555', marginBottom: 4 },
  felt: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    fontSize: 17,
    marginBottom: 16,
    backgroundColor: '#fff',
  },
  flerlinjet: { minHeight: 120 },
  formTop: { flexDirection: 'row', marginBottom: 8 },
  storKnap: {
    backgroundColor: BLAA,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  storKnapTekst: { color: '#fff', fontSize: 18, fontWeight: '700' },
  kvittering: { backgroundColor: '#e8f5e9', borderRadius: 12, padding: 14, marginBottom: 12 },
  kvitteringTitel: { color: '#2e7d32', fontSize: 18, fontWeight: '700' },
  kvitteringTekst: { color: '#2e7d32', marginTop: 2 },
  sag: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d0d7e2',
  },
  sagTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sagNummer: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  sagSted: { fontSize: 17, fontWeight: '600', marginTop: 6 },
  sagLinje: { fontSize: 15, marginTop: 4 },
  sagBeskrivelse: { fontSize: 15, color: '#333', marginTop: 10 },
  under: { fontSize: 13, color: '#777', marginTop: 2 },
  chip: {
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  lagerChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#e8eef5',
    borderWidth: 1,
    borderColor: '#b8c8da',
  },
  lagerChipAktiv: { backgroundColor: '#2e5f8a', borderColor: '#2e5f8a' },
  lagerChipTekst: { fontSize: 15, color: '#333' },
  tomLinjer: { color: '#777', marginBottom: 12 },
  linje: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d0d7e2',
  },
  linjeTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  linjeNavn: { fontSize: 17, fontWeight: '600' },
  linjeBund: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  serienr: { flex: 1, marginBottom: 0, paddingVertical: 8, fontSize: 15 },
  fjern: { padding: 6 },
  fjernTekst: { fontSize: 18, color: '#999' },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepKnap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#e3f2fd',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTekst: { fontSize: 22, color: BLAA, fontWeight: '600' },
  stepAntal: { fontSize: 20, fontWeight: '700', minWidth: 40, textAlign: 'center' },
  tilfoejRaekke: { flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 16 },
  lilleKnap: {
    flex: 1,
    backgroundColor: '#e3f2fd',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  lilleKnapTekst: { color: BLAA, fontSize: 16, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ramme: { width: 240, height: 240, borderWidth: 3, borderColor: '#fff', borderRadius: 16 },
  overlayTekst: {
    marginTop: 24,
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    overflow: 'hidden',
  },
  faerdigKnap: {
    position: 'absolute',
    bottom: 32,
    left: 24,
    right: 24,
    backgroundColor: BLAA,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  soegRaekke: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#ddd',
  },
  plus: { fontSize: 28, color: BLAA, fontWeight: '600', marginLeft: 12 },
});
