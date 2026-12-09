# Byg Lagerstyring som en rigtig iPhone-app

Appen er skrevet i React Native, så den bliver bygget som en ægte native iOS-app.
Her bygges den i skyen med **EAS** (Expo Application Services) og installeres via **TestFlight**.
Du behøver ikke en Mac eller Xcode.

## Det skal du bruge (én gang)

1. **Apple Developer-konto** (99 $ om året): <https://developer.apple.com/programs/>.
   Det kan tage op til et par dage, før Apple har godkendt den.
2. **Expo-konto** (gratis): <https://expo.dev/signup>. Du har sikkert allerede en fra Expo Go.
3. **TestFlight** fra App Store på din iPhone.

## Første build

Kør i mappen `app/`:

```bash
npm install
npx eas-cli@latest login          # log ind med din Expo-konto
npx eas-cli@latest init           # opretter projektet hos Expo og skriver id i app.json
npx eas-cli@latest build --platform ios --profile production
```

Undervejs spørger EAS om du vil logge ind med din Apple-konto, så den selv kan lave
certifikater og provisioning. Svar **ja** til det hele.

Bygget tager typisk 10–20 minutter. Når det er færdigt:

```bash
npx eas-cli@latest submit --platform ios --latest
```

Det sender appen til App Store Connect. Efter 5–15 minutter kan du i
[App Store Connect](https://appstoreconnect.apple.com) → din app → **TestFlight** tilføje
dig selv som tester. Så dukker **Lagerstyring** op i TestFlight-appen og kan installeres.

Husk at committe ændringen i `app.json` fra `eas init` (`extra.eas.projectId`).

## Nye versioner

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Byggenummeret tælles automatisk op. Når Apple har behandlet bygget, kan du opdatere appen i TestFlight.

## Server-adressen

- Den færdige app kan tale med Django på dit lokale netværk via `http://`, fx `192.168.1.20:8000`.
- Skal appen bruges uden for kontoret, skal Django ligge på en server med **https**.
  Så skriver du fx `https://lager.ditfirma.dk` i Server-feltet.

## Android senere

Samme kode bygges til Android med:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Det giver en `.apk`, du kan installere direkte. Til `http://`-adresser på Android skal
der lige slås én indstilling til først. Sig til, når det bliver aktuelt.
