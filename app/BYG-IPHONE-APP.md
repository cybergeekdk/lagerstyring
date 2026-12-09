# Installér Lagerstyring på udvalgte iPhones

Appen er skrevet i React Native, så den bliver bygget som en ægte native iOS-app.
Den kommer **ikke** i App Store. I stedet installeres den direkte på de telefoner, I
selv registrerer (Apples "ad hoc"-distribution). Bygget laves i skyen med **EAS**
(Expo Application Services), så du behøver ikke en Mac eller Xcode.

## Det skal du bruge (én gang)

1. **Apple Developer-konto** (99 $ om året): <https://developer.apple.com/programs/>.
   Den kræves også, når appen ikke kommer i App Store. Godkendelsen kan tage et par dage.
2. **Expo-konto** (gratis): <https://expo.dev/signup>. Du har sikkert allerede en fra Expo Go.

Kør resten i mappen `app/` på din computer.

## 1. Log ind og opret projektet

```bash
npm install
npx eas-cli@latest login     # din Expo-konto
npx eas-cli@latest init      # skriver projektets id i app.json – commit den ændring
```

## 2. Registrér telefonerne

```bash
npx eas-cli@latest device:create
```

Vælg **"Website"**. Du får et link og en QR-kode. Åbn linket i **Safari** på hver telefon,
der skal have appen, og installér den lille profil, som siden beder om
(Indstillinger → "Profil hentet" → Installér). Så er telefonens id registreret hos Apple.

Send gerne linket til kollegerne, så de selv kan gøre det. Se de registrerede telefoner med
`npx eas-cli@latest device:list`.

## 3. Byg appen

```bash
npx eas-cli@latest build --platform ios --profile preview
```

Første gang spørger EAS, om den må logge ind på din Apple-konto og lave certifikat og
provisioning-profil. Svar **ja** til det hele. Profilen kommer til at indeholde præcis de
telefoner, du har registreret.

Bygget tager typisk 10–20 minutter.

## 4. Installér på telefonerne

Når bygget er færdigt, viser EAS et link og en QR-kode (det kan også findes på
<https://expo.dev> under projektet → Builds). Åbn det på hver telefon og tryk **Install**.

Første gang skal **Udviklertilstand** slås til på telefonen (iOS 16 og nyere):
Indstillinger → Anonymitet & sikkerhed → Udviklertilstand → slå til og genstart.

## Ny telefon eller ny version

- **Ny telefon:** registrér den (trin 2), og byg igen (trin 3). EAS spørger om de nye
  telefoner skal med i profilen. Svar ja. Telefoner der ikke er registreret, kan ikke
  installere appen.
- **Ny version:** byg igen (trin 3), og installér fra det nye link. Data på telefonen bevares.

Apple tillader op til 100 iPhones pr. år på kontoen. Appens certifikat udløber efter et år,
så byg en ny version mindst én gang om året.

## Server-adressen

- Appen kan tale med Django på jeres lokale netværk via `http://`, fx `192.168.1.20:8000`.
- Skal appen bruges uden for kontoret, skal Django ligge på en server med **https**.
  Så skriver I fx `https://lager.ditfirma.dk` i Server-feltet.

## Alternativ: TestFlight

Bliver der mange telefoner, eller vil I slippe for at registrere hver telefon, kan appen
også deles via TestFlight uden at komme i App Store:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Inviter derefter testerne i [App Store Connect](https://appstoreconnect.apple.com) → TestFlight.
TestFlight-builds udløber dog efter 90 dage.

## Android senere

Samme kode bygges til Android med:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Det giver en `.apk`, som kan installeres direkte på telefonerne uden registrering.
Til `http://`-adresser på Android skal der lige slås én indstilling til først. Sig til,
når det bliver aktuelt.
