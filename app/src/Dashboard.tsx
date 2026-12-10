import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { hentMig, Mig, Session } from './api';
import { useLager } from './lager';

type Lager = ReturnType<typeof useLager>;
export type Fane = 'hjem' | 'scan' | 'varer' | 'rma' | 'menu';

const LAV_BEHOLDNING = 2; // varer med højst så mange stk. regnes som "næsten udsolgt"

export function Dashboard({
  session,
  lager,
  onGaaTil,
}: {
  session: Session;
  lager: Lager;
  onGaaTil: (fane: Fane) => void;
}) {
  const [mig, setMig] = useState<Mig | null>(null);

  // Navn og seneste udtag hentes når der er net. Uden net vises resten stadig.
  useEffect(() => {
    hentMig(session)
      .then(setMig)
      .catch(() => {});
  }, [session, lager.synkroniseret]);

  const varer =
    lager.mitLager === null
      ? lager.varer
      : lager.varer.filter((v) => v.lokation_id === lager.mitLager);
  const stk = varer.reduce((sum, v) => sum + Math.max(0, v.antal), 0);
  const udsolgt = varer.filter((v) => v.antal <= 0);
  const lav = varer.filter((v) => v.antal > 0 && v.antal <= LAV_BEHOLDNING);
  const opmaerksomhed = [...udsolgt, ...lav].slice(0, 6);
  const fornavn = mig?.navn?.split(' ')[0] || mig?.brugernavn;

  return (
    <ScrollView
      contentContainerStyle={s.indhold}
      refreshControl={
        <RefreshControl refreshing={lager.synkroniserer} onRefresh={lager.synkroniser} />
      }
    >
      <Text style={s.hej}>{fornavn ? `Hej ${fornavn}` : 'Velkommen'}</Text>
      <Pressable onPress={() => onGaaTil('menu')}>
        <Text style={s.lager}>
          {lager.mitLagerNavn
            ? `★ ${lager.mitLagerNavn}`
            : 'Alle lagre · tryk for at vælge dit lager'}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => onGaaTil('scan')}
        style={({ pressed }) => [s.scanKnap, pressed && { opacity: 0.8 }]}
      >
        <Text style={s.scanIkon}>▣</Text>
        <View>
          <Text style={s.scanTekst}>Scan vare</Text>
          <Text style={s.scanUnder}>Når du tager noget fra hylden</Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() => onGaaTil('rma')}
        style={({ pressed }) => [s.rmaKnap, pressed && { opacity: 0.8 }]}
      >
        <Text style={s.rmaIkon}>⚠</Text>
        <View style={{ flex: 1 }}>
          <Text style={s.rmaTekst}>Opret RMA-sag</Text>
          <Text style={s.rmaUnder}>Fejlmeld defekte varer der skal retur</Text>
        </View>
      </Pressable>

      <View style={s.felter}>
        <Tal tal={varer.length} tekst="Varer" onPress={() => onGaaTil('varer')} />
        <Tal tal={stk} tekst="Stk. på lager" onPress={() => onGaaTil('varer')} />
        <Tal tal={udsolgt.length} tekst="Udsolgt" farve={udsolgt.length ? ROED : undefined} />
        <Tal
          tal={lav.length}
          tekst={`Højst ${LAV_BEHOLDNING} stk.`}
          farve={lav.length ? ORANGE : undefined}
        />
      </View>

      {lager.ventende > 0 && (
        <View style={s.info}>
          <Text style={s.infoTekst}>
            {lager.ventende} udtag venter på at blive sendt. Det sker automatisk, når der er net.
          </Text>
        </View>
      )}

      {opmaerksomhed.length > 0 && (
        <Kort titel="Kræver opmærksomhed">
          {opmaerksomhed.map((v) => (
            <View key={v.id} style={s.raekke}>
              <View style={{ flex: 1 }}>
                <Text style={s.navn}>{v.navn}</Text>
                <Text style={s.under}>
                  {[lager.mitLager === null ? v.lokation : '', v.placering]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text style={[s.antal, { color: v.antal <= 0 ? ROED : ORANGE }]}>{v.antal}</Text>
            </View>
          ))}
        </Kort>
      )}

      {mig && mig.seneste_udtag.length > 0 && (
        <Kort titel="Dine seneste udtag">
          {mig.seneste_udtag.slice(0, 5).map((u, i) => (
            <View key={i} style={s.raekke}>
              <Text style={[s.navn, { flex: 1, fontWeight: '400' }]}>
                {u.antal} × {u.vare}
              </Text>
              <Text style={s.under}>{tid(u.tidspunkt)}</Text>
            </View>
          ))}
        </Kort>
      )}

      <Text style={s.status}>
        {lager.offline
          ? 'Ingen forbindelse – viser gemte varer'
          : lager.synkroniseret
            ? `Opdateret ${tid(lager.synkroniseret)} · træk ned for at opdatere`
            : 'Henter varer…'}
      </Text>
    </ScrollView>
  );
}

const ROED = '#c62828';
const ORANGE = '#e65100';

function Tal({
  tal,
  tekst,
  farve,
  onPress,
}: {
  tal: number;
  tekst: string;
  farve?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [s.felt, pressed && { opacity: 0.7 }]}
    >
      <Text style={[s.feltTal, farve ? { color: farve } : null]}>
        {tal.toLocaleString('da-DK')}
      </Text>
      <Text style={s.feltTekst}>{tekst}</Text>
    </Pressable>
  );
}

function Kort({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <View style={s.kort}>
      <Text style={s.kortTitel}>{titel}</Text>
      {children}
    </View>
  );
}

function tid(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  const idag = new Date().toDateString() === d.toDateString();
  return idag
    ? `kl. ${p(d.getHours())}:${p(d.getMinutes())}`
    : `${d.getDate()}/${d.getMonth() + 1} kl. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const s = StyleSheet.create({
  indhold: { padding: 16, paddingBottom: 32 },
  hej: { fontSize: 30, fontWeight: '700' },
  lager: { fontSize: 16, color: '#1565c0', marginTop: 4, marginBottom: 16 },
  scanKnap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1565c0',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    gap: 16,
  },
  scanIkon: { fontSize: 44, color: '#fff' },
  scanTekst: { fontSize: 24, fontWeight: '700', color: '#fff' },
  scanUnder: { fontSize: 14, color: '#d6e4ff', marginTop: 2 },
  rmaKnap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: '#f0c48a',
  },
  rmaIkon: { fontSize: 30, color: '#e65100' },
  rmaTekst: { fontSize: 19, fontWeight: '700', color: '#1b2b40' },
  rmaUnder: { fontSize: 14, color: '#555', marginTop: 2 },
  felter: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  felt: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d0d7e2',
  },
  feltTal: { fontSize: 32, fontWeight: '800', color: '#1b2b40' },
  feltTekst: { fontSize: 14, color: '#555', marginTop: 2 },
  info: { backgroundColor: '#fff3e0', borderRadius: 12, padding: 12, marginBottom: 16 },
  infoTekst: { color: '#8a4b00', fontSize: 15 },
  kort: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 14,
    paddingVertical: 8,
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d0d7e2',
  },
  kortTitel: { fontSize: 17, fontWeight: '700', paddingHorizontal: 16, paddingVertical: 8 },
  raekke: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#e3e7ee',
  },
  navn: { fontSize: 16, fontWeight: '600' },
  under: { fontSize: 13, color: '#777', marginTop: 2 },
  antal: { fontSize: 22, fontWeight: '800', marginLeft: 12 },
  status: { textAlign: 'center', color: '#777', fontSize: 13, marginTop: 4 },
});
