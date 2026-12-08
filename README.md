# Lagerstyring

Simpel lagerstyring: scan en QR-kode med mobilen og se varens navn og antal.
Varer oprettes og rettes på en admin-hjemmeside (Django).

- `backend/` – Django med admin-side og et lille API
- `app/` – mobilapp (React Native med Expo) til iPhone, og senere Android fra samme kode

## 1. Start backend

Kræver Python 3.12 eller nyere.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser  # din admin-bruger
python manage.py runserver 0.0.0.0:8000
```

Åbn http://localhost:8000/admin/ og log ind.

### I admin
- **Varer → Tilføj vare:** skriv navn og antal. Koden til QR-koden laves automatisk, og QR-koden vises på varen når den er gemt.
- **Ret antal:** direkte i listen over varer, tryk "Gem" nederst.
- **Print QR-etiketter:** markér varerne i listen, vælg "Print QR-etiketter (PDF)" i handlinger og tryk "Udfør". Du får et A4-ark med 3 × 8 etiketter (70 × 37 mm), som passer til almindelige etiketark.
- **Brugere til appen:** opret dem under Brugere. En almindelig bruger (uden admin-adgang) kan logge ind i appen og slå varer op.

## 2. Start appen på din iPhone

Kræver Node.js 20 eller nyere og appen **Expo Go** fra App Store på iPhonen.
Telefon og computer skal være på samme Wi-Fi.

```bash
cd app
npm install
npx expo start
```

Scan QR-koden i terminalen med iPhonens kamera, så åbner appen i Expo Go.

Log ind i appen med:
- **Server:** computerens IP-adresse og Djangos port 8000, fx `192.168.1.20:8000`. Brug ikke Expo-adressen med port 8081, den er kun til at åbne appen.
  (find IP'en på Mac med `ipconfig getifaddr en0`, på Windows med `ipconfig`)
- **Brugernavn og adgangskode:** en bruger fra Django admin

Peg kameraet mod en etiket, så vises varens navn og antal.

## API

Alle kald undtagen login kræver headeren `Authorization: Token <token>`.

| Metode | Sti | Beskrivelse |
|---|---|---|
| POST | `/api/login/` | `{"username", "password"}` → `{"token"}` |
| GET | `/api/varer/<kode>/` | Varen med koden (navn, antal, placering, beskrivelse) eller 404 |
| GET | `/api/mig/` | Hvem er logget ind |

## Tests

```bash
cd backend && python manage.py test
cd app && npx tsc --noEmit
```

## Senere

- **Drift:** sæt `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0` og `DJANGO_ALLOWED_HOSTS` og kør bag HTTPS.
  En rigtig app-build (App Store/TestFlight) kræver HTTPS til serveren.
- **App Store og Android:** byg med EAS (`npx eas-cli@latest build`), som ikke kræver Mac eller Xcode.
