# Installér Lagerstyring på iPhone

Der er to veje:

- **Gratis, på din egen iPhone** med din Mac og et almindeligt Apple-ID (nedenfor).
  Appen skal geninstalleres hver 7. dag.
- **Udvalgte telefoner uden App Store** med en betalt Apple Developer-konto (længere nede).
  Appen holder et år, og kolleger kan selv installere den.

---

## Gratis: din egen iPhone via Mac og Xcode

### Det skal du bruge (én gang)

1. **Xcode** fra Mac App Store. Åbn det én gang, og lad det installere det ekstra, det beder om.
2. **CocoaPods**: kør `brew install cocoapods` i Terminal. Har du ikke Homebrew, så se <https://brew.sh>.
3. **Dit Apple-ID i Xcode**: Xcode → Settings → Accounts → **+** → Apple ID. Det er gratis
   og giver et "Personal Team".
4. **Udviklertilstand på iPhonen**: Indstillinger → Anonymitet & sikkerhed →
   Udviklertilstand → slå til og genstart. (Punktet dukker først op, når telefonen har været
   tilsluttet Xcode én gang.)

### Byg og installér

Tilslut iPhonen med kabel, lås den op, og tryk **Stol på** hvis den spørger. Kør så i mappen `app/`:

```bash
npm install
npx expo prebuild --platform ios
open ios/Lagerstyring.xcworkspace
```

I Xcode: vælg **Lagerstyring** i venstre side → fanen **Signing & Capabilities** →
**Team**: vælg dit navn (Personal Team). Får du en fejl om bundle identifier, så ret
`dk.cybergeek.lagerstyring` til noget unikt, fx `dk.ditnavn.lagerstyring`, både i Xcode og
i `app.json`. Luk Xcode igen.

```bash
npx expo run:ios --device --configuration Release
```

Vælg din iPhone på listen. Release-bygget betyder, at appen kører selv uden at computeren
skal være tændt.

Første gang appen åbnes på telefonen, siger iOS at udvikleren ikke er godkendt. Gå til
Indstillinger → Generelt → **VPN og enhedsadministration** → dit Apple-ID → **Stol på**.

### Hver 7. dag

Med gratis Apple-ID udløber appen efter 7 dage og vil ikke længere åbne. Tilslut telefonen
og kør igen:

```bash
npx expo run:ios --device --configuration Release
```

Data på telefonen (login, gemte varer og ventende udtag) bevares.

Efter `git pull` med ændringer i `app.json` eller nye pakker: kør
`npx expo prebuild --platform ios --clean` først og vælg Team i Xcode igen.

### Endnu simplere: Expo Go

Til test virker **Expo Go** stadig gratis og uden udløb: kør `npx expo start` og scan
QR-koden. Appen kører så kun, mens computeren kører `expo start`.

### Fejlfinding

**"codesign vil have adgang til nøglen …" igen og igen**
Mac'en spørger efter din adgangskode for hver fil. Giv codesign fast adgang til nøglen ved at køre dette i Terminal:

```bash
security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db
```

Indtast Mac'ens adgangskode, når den spørger, og byg igen.

**"ApplicationVerificationFailed" ved installation**
Appen er ikke signeret med et team, som telefonen kender. I Xcode → Lagerstyring →
Signing & Capabilities skal Team være dit **Personal Team**. Bundle Identifier skal
være unik for dig, fx `dk.michaelmadsen.lagerstyring`. Ret den også i `app.json`
(`ios.bundleIdentifier`), så den ikke springer tilbage ved næste `prebuild`.

**"Operation not permitted" (EPERM) i "Bundle React Native code and images"**
Det skyldes Xcodes "User Script Sandboxing". Projektet slår det nu selv fra, når du kører
`npx expo prebuild --platform ios --clean`. Ellers kan du gøre det i Xcode → Lagerstyring →
Build Settings → søg "sandboxing" → **User Script Sandboxing = No**.

---

## Udvalgte telefoner uden App Store (kræver Apple Developer-konto)

Appen er skrevet i React Native, så den bliver bygget som en ægte native iOS-app.
Den kommer **ikke** i App Store. I stedet installeres den direkte på de telefoner, I
selv registrerer (Apples "ad hoc"-distribution). Bygget laves i skyen med **EAS**
(Expo Application Services), så du behøver ikke en Mac eller Xcode.

### Det skal du bruge (én gang)

1. **Apple Developer-konto** (99 $ om året): <https://developer.apple.com/programs/>.
   Den kræves også, når appen ikke kommer i App Store. Godkendelsen kan tage et par dage.
2. **Expo-konto** (gratis): <https://expo.dev/signup>. Du har sikkert allerede en fra Expo Go.

Kør resten i mappen `app/` på din computer.

### 1. Log ind og opret projektet

```bash
npm install
npx eas-cli@latest login     # din Expo-konto
npx eas-cli@latest init      # skriver projektets id i app.json – commit den ændring
```

### 2. Registrér telefonerne

```bash
npx eas-cli@latest device:create
```

Vælg **"Website"**. Du får et link og en QR-kode. Åbn linket i **Safari** på hver telefon,
der skal have appen, og installér den lille profil, som siden beder om
(Indstillinger → "Profil hentet" → Installér). Så er telefonens id registreret hos Apple.

Send gerne linket til kollegerne, så de selv kan gøre det. Se de registrerede telefoner med
`npx eas-cli@latest device:list`.

### 3. Byg appen

```bash
npx eas-cli@latest build --platform ios --profile preview
```

Første gang spørger EAS, om den må logge ind på din Apple-konto og lave certifikat og
provisioning-profil. Svar **ja** til det hele. Profilen kommer til at indeholde præcis de
telefoner, du har registreret.

Bygget tager typisk 10–20 minutter.

### 4. Installér på telefonerne

Når bygget er færdigt, viser EAS et link og en QR-kode (det kan også findes på
<https://expo.dev> under projektet → Builds). Åbn det på hver telefon og tryk **Install**.

Første gang skal **Udviklertilstand** slås til på telefonen (iOS 16 og nyere):
Indstillinger → Anonymitet & sikkerhed → Udviklertilstand → slå til og genstart.

### Ny telefon eller ny version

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
