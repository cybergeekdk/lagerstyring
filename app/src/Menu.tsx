import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import appJson from '../app.json';
import { hentMig, IkkeLoggetInd, Mig, Session } from './api';
import { useLager } from './lager';

type Lager = ReturnType<typeof useLager>;
type Side = 'menu' | 'lager' | 'bruger' | 'hjaelp' | 'om';

export function Menu({
  session,
  lager,
  onLogud,
}: {
  session: Session;
  lager: Lager;
  onLogud: () => void;
}) {
  const [side, setSide] = useState<Side>('menu');

  if (side === 'menu') {
    return (
      <ScrollView>
        <Text style={s.overskrift}>Menu</Text>
        <MenuPunkt
          ikon="🏭"
          tekst="Mit lager"
          undertekst={lager.mitLagerNavn ?? 'Ikke valgt – vælg det lager du arbejder på'}
          onPress={() => setSide('lager')}
        />
        <MenuPunkt
          ikon="👤"
          tekst="Bruger"
          undertekst="Din konto og dine udtag"
          onPress={() => setSide('bruger')}
        />
        <MenuPunkt
          ikon="❓"
          tekst="Hjælp"
          undertekst="Sådan bruger du appen"
          onPress={() => setSide('hjaelp')}
        />
        <MenuPunkt
          ikon="ℹ️"
          tekst="Om"
          undertekst="Version og server"
          onPress={() => setSide('om')}
        />
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Pressable onPress={() => setSide('menu')} style={s.tilbage}>
        <Text style={s.link}>‹ Menu</Text>
      </Pressable>
      {side === 'lager' && <MitLager lager={lager} onValgt={() => setSide('menu')} />}
      {side === 'bruger' && <Bruger session={session} lager={lager} onLogud={onLogud} />}
      {side === 'hjaelp' && <Hjaelp />}
      {side === 'om' && <Om session={session} lager={lager} />}
    </View>
  );
}

function MenuPunkt({
  ikon,
  tekst,
  undertekst,
  onPress,
}: {
  ikon: string;
  tekst: string;
  undertekst: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.punkt, pressed && { backgroundColor: '#f2f2f2' }]}
    >
      <Text style={s.ikon}>{ikon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={s.punktTekst}>{tekst}</Text>
        <Text style={s.punktUnder}>{undertekst}</Text>
      </View>
      <Text style={s.pil}>›</Text>
    </Pressable>
  );
}

function Bruger({
  session,
  lager,
  onLogud,
}: {
  session: Session;
  lager: Lager;
  onLogud: () => void;
}) {
  const [mig, setMig] = useState<Mig | null>(null);
  const [fejl, setFejl] = useState('');
  const [henter, setHenter] = useState(true);

  const hent = useCallback(async () => {
    setHenter(true);
    setFejl('');
    try {
      setMig(await hentMig(session));
    } catch (e) {
      if (e instanceof IkkeLoggetInd) onLogud();
      else setFejl((e as Error).message);
    } finally {
      setHenter(false);
    }
  }, [session, onLogud]);

  useEffect(() => {
    hent();
  }, [hent]);

  return (
    <ScrollView
      contentContainerStyle={s.indhold}
      refreshControl={<RefreshControl refreshing={henter && !!mig} onRefresh={hent} />}
    >
      <Text style={s.overskrift}>Bruger</Text>
      {henter && !mig ? <ActivityIndicator /> : null}
      {fejl ? <Text style={s.fejl}>{fejl}</Text> : null}
      {mig && (
        <>
          <Felt label="Navn" vaerdi={mig.navn || '–'} />
          <Felt label="Brugernavn" vaerdi={mig.brugernavn} />
          {mig.email ? <Felt label="E-mail" vaerdi={mig.email} /> : null}
          <Felt label="Rolle" vaerdi={mig.admin ? 'Administrator' : 'Lagermedarbejder'} />
          {lager.ventende > 0 && (
            <Felt label="Venter på at blive sendt" vaerdi={`${lager.ventende} udtag`} />
          )}

          <Text style={s.underoverskrift}>Dine seneste udtag</Text>
          {mig.seneste_udtag.length === 0 ? (
            <Text style={s.broed}>Du har ikke taget noget endnu.</Text>
          ) : (
            mig.seneste_udtag.map((u, i) => (
              <View key={i} style={s.udtag}>
                <Text style={{ flex: 1, fontSize: 16 }}>
                  {u.antal} × {u.vare}
                </Text>
                <Text style={s.punktUnder}>{tid(u.tidspunkt)}</Text>
              </View>
            ))
          )}

          {mig.admin && (
            <Pressable
              onPress={() => Linking.openURL(`${session.server}/admin/`)}
              style={s.knapLys}
            >
              <Text style={s.link}>Åbn admin-siden</Text>
            </Pressable>
          )}
        </>
      )}
      <Pressable onPress={onLogud} style={s.logud}>
        <Text style={s.logudTekst}>Log ud</Text>
      </Pressable>
      {lager.ventende > 0 && (
        <Text style={[s.punktUnder, { textAlign: 'center', marginTop: 8 }]}>
          Udtag der venter bliver sendt, når du logger ind igen.
        </Text>
      )}
    </ScrollView>
  );
}

function MitLager({ lager, onValgt }: { lager: Lager; onValgt: () => void }) {
  const valg: { id: number | null; navn: string; info: string }[] = [
    { id: null, navn: 'Intet valgt', info: 'Vis varer fra alle lagre' },
    ...lager.lokationer.map((l) => ({
      id: l.id,
      navn: l.navn,
      info: [l.by, l.adresse].filter(Boolean).join(', '),
    })),
  ];
  return (
    <ScrollView contentContainerStyle={s.indhold}>
      <Text style={s.overskrift}>Mit lager</Text>
      <Text style={s.broed}>
        Vælg det lager du arbejder på. Varelisten viser så det lager først, og appen advarer, hvis
        du scanner en vare fra et andet lager.
      </Text>
      {lager.lokationer.length === 0 && (
        <Text style={s.broed}>
          Der er ingen lagre endnu. De oprettes på admin-siden under Lagerlokationer.
        </Text>
      )}
      {valg.map((v) => (
        <Pressable
          key={v.id ?? '__ingen'}
          onPress={async () => {
            await lager.setMitLager(v.id);
            onValgt();
          }}
          style={({ pressed }) => [s.punkt, pressed && { backgroundColor: '#f2f2f2' }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={s.punktTekst}>{v.navn}</Text>
            {v.info ? <Text style={s.punktUnder}>{v.info}</Text> : null}
          </View>
          {lager.mitLager === v.id && <Text style={[s.pil, { color: '#1565c0' }]}>✓</Text>}
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Hjaelp() {
  return (
    <ScrollView contentContainerStyle={s.indhold}>
      <Text style={s.overskrift}>Hjælp</Text>
      <Afsnit titel="Startsiden">
        Appen åbner på Hjem, som viser dit lager, hvor mange varer og stk. der er, hvad der er
        udsolgt eller næsten udsolgt, og dine seneste udtag. Tryk "Scan vare" for at scanne.
        Træk ned for at hente de nyeste tal.
      </Afsnit>
      <Afsnit titel="Tag en vare fra hylden">
        Gå til fanen Scan og peg kameraet mod varens QR-etiket. Vælg hvor mange du tager med − og +,
        og tryk "Tag". Antallet trækkes fra lageret med det samme.
      </Afsnit>
      <Afsnit titel="Flere lagre">
        Vælg dit lager under Menu → Mit lager. Varelisten viser så dit lager, og du kan skifte til
        et andet lager eller "Alle lagre" med knapperne øverst. Scanner du en vare fra et andet
        lager, får du en advarsel, men du kan stadig tage den.
      </Afsnit>
      <Afsnit titel="Se alle varer">
        Fanen Varer viser alle varer og hvor mange der er på lager. Tryk på en kategori øverst for
        kun at se den. Søg efter navn, kode, placering eller serienummer. Træk listen ned for at
        hente de nyeste tal.
      </Afsnit>
      <Afsnit titel="Uden internet">
        Alle varer ligger på telefonen, så du kan scanne uden net. Dine udtag gemmes og sendes
        automatisk, når der er forbindelse igen. Linjen øverst viser hvor mange der venter.
      </Afsnit>
      <Afsnit titel="Ukendt vare">
        Er varen lige oprettet, så tryk på linjen øverst for at hente varerne igen. Findes den
        stadig ikke, så kontakt den der styrer lageret.
      </Afsnit>
      <Afsnit titel="Udtag afvist">
        Hvis der ikke var nok på lager, da dit udtag nåede serveren, vises en rød besked øverst.
        Tjek antallet og giv besked til den der styrer lageret.
      </Afsnit>
      <Afsnit titel="Kan ikke logge ind">
        Server skal være adressen på lagerserveren, fx 192.168.1.20:8000. Brugernavn og adgangskode
        får du af den der styrer lageret.
      </Afsnit>
      <Afsnit titel="Kameraet virker ikke">
        Giv appen adgang til kameraet i iPhonens Indstillinger, og sørg for at etiketten er ren og
        godt oplyst.
      </Afsnit>
    </ScrollView>
  );
}

function Om({ session, lager }: { session: Session; lager: Lager }) {
  return (
    <ScrollView contentContainerStyle={s.indhold}>
      <Text style={s.overskrift}>Om</Text>
      <Text style={s.broed}>
        Lagerstyring holder styr på hvad der er på lager. Scan en vare, når du tager den fra hylden,
        så er lageret altid opdateret. Varer og QR-etiketter styres fra admin-siden.
      </Text>
      <Felt label="Version" vaerdi={appJson.expo.version} />
      <Felt label="Server" vaerdi={session.server} />
      <Felt label="Mit lager" vaerdi={lager.mitLagerNavn ?? 'Ikke valgt'} />
      <Felt label="Varer på telefonen" vaerdi={String(lager.varer.length)} />
      <Felt
        label="Sidst opdateret"
        vaerdi={lager.synkroniseret ? tid(lager.synkroniseret) : 'Ikke endnu'}
      />
      <Felt
        label="System"
        vaerdi={`${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version}`}
      />
    </ScrollView>
  );
}

function Felt({ label, vaerdi }: { label: string; vaerdi: string }) {
  return (
    <View style={s.felt}>
      <Text style={s.feltLabel}>{label}</Text>
      <Text style={s.feltVaerdi} selectable>
        {vaerdi}
      </Text>
    </View>
  );
}

function Afsnit({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={s.underoverskrift}>{titel}</Text>
      <Text style={s.broed}>{children}</Text>
    </View>
  );
}

function tid(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()}/${d.getMonth() + 1} kl. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const s = StyleSheet.create({
  overskrift: { fontSize: 28, fontWeight: '700', margin: 16, marginBottom: 12 },
  underoverskrift: {
    fontSize: 17,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 6,
    marginHorizontal: 16,
  },
  broed: { fontSize: 16, lineHeight: 22, color: '#333', marginHorizontal: 16, marginBottom: 12 },
  indhold: { paddingBottom: 32 },
  tilbage: { paddingHorizontal: 16, paddingTop: 8 },
  link: { color: '#1565c0', fontSize: 17 },
  punkt: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#ddd',
  },
  ikon: { fontSize: 24, width: 40 },
  punktTekst: { fontSize: 18, fontWeight: '600' },
  punktUnder: { fontSize: 13, color: '#777', marginTop: 2 },
  pil: { fontSize: 28, color: '#bbb' },
  felt: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#eee',
  },
  feltLabel: { fontSize: 13, color: '#777' },
  feltVaerdi: { fontSize: 17, marginTop: 2 },
  udtag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#eee',
  },
  fejl: { color: '#c62828', marginHorizontal: 16, marginBottom: 12 },
  knapLys: {
    margin: 16,
    padding: 14,
    borderRadius: 10,
    backgroundColor: '#e3f2fd',
    alignItems: 'center',
  },
  logud: {
    margin: 16,
    marginTop: 24,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#c62828',
    alignItems: 'center',
  },
  logudTekst: { color: '#c62828', fontSize: 17, fontWeight: '600' },
});
