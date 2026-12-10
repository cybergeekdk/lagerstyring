# Lagerstyring

Simpel lagerstyring: alle varer ligger på mobilen, og man scanner en QR-kode, når man tager en vare fra hylden.
Varer oprettes og rettes på en admin-hjemmeside (Django).

- `backend/` – Django med admin-side og et lille API
- `app/` – mobilapp (React Native med Expo) til iPhone, og senere Android fra samme kode
- `screenshots/` – [skærmbilleder](screenshots/) af admin og app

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

Åbn http://localhost:8000/ og log ind med din admin-bruger. Du lander i den nye **admin-portal** (`/portal/`).
Den klassiske Django-admin findes stadig på http://localhost:8000/admin/ (link nederst i portalens menu).

### Admin-portalen
Bygget med Django-templates og [htmx](https://htmx.org), så siderne opdaterer sig uden at genindlæse. Der er intet build-trin: htmx ligger i `backend/portal/static/portal/`.
Kun brugere med "Administrationsadgang" (staff) kan logge ind. Almindelige app-brugere bliver afvist.

- **Overblik:** antal varer og stk., næsten udsolgte (højst 2 stk.), udsolgte og stk. taget i dag. Listen "Kræver opmærksomhed" har − og + til at rette antal med det samme. "Seneste udtag" opdaterer sig selv hvert 30. sekund.
- **Søg øverst** (tast `/`): find en vare på navn, kode, serienr., RMA-nr. eller placering, og klik for at åbne den.
- **Varer:** søg mens du skriver, filtrér på lager, kategori og status, og sortér. Ret antal med − og +. Klik på en vare for at rette den i et vindue med QR-kode, "Print etiket" og seneste udtag. Markér varer og tryk "Print QR-etiketter (PDF)", eller tryk "Etiketter" for alle varer i den viste liste.
- **Lagre:** et kort pr. lager med varer, stk. og udsolgte. Opret, ret og luk lagre. Et lager med varer kan ikke slettes.
- **Kategorier:** tilføj, omdøb og slet direkte i listen.
- **Udtag:** alle udtag med filter på vare, lager, bruger og periode. "Hent som CSV" giver en fil, der kan åbnes i Excel.
- **RMA-sager:** fejlmeldte varer der skal retur. En sag har *hvor fejlen er sket*, lager, en beskrivelse af fejlen og en eller flere varer (produkt, serienr. og antal). Opret med "Ny RMA-sag" øverst, eller "Opret RMA-sag" i en vares vindue. Vælg varen fra listen for at koble den til lageret, eller skriv et produktnavn. Klik på en sag for at ændre status (Ny, Sendt retur, Afsluttet) og skrive leverandørens RMA-nr. En RMA-sag ændrer ikke antal på lager.

Skærmbilleder: [screenshots/portal](screenshots/portal/).

### I den klassiske Django-admin
- **Lagerlokationer:** opret et lager for hver by under Lagerlokationer. De kan omdøbes når som helst. Lukker et lager, så fjern fluebenet i "Aktiv": det kan så ikke vælges til nye varer, men varerne og historikken bevares. Et lager med varer kan ikke slettes, før varerne er flyttet.
- **Kategorier:** opret dem under Kategorier. Listen viser hvor mange varer der er i hver. Sletter du en kategori, beholdes varerne, de får bare ingen kategori.
- **Varer → Tilføj vare:** skriv navn og antal, og vælg lager og evt. kategori, placering, serienr. og RMA-nr. Serienr. og RMA-nr. kan kun ændres her i admin, appen viser dem kun. RMA-nr. er tomt som standard. Koden til QR-koden laves automatisk, og QR-koden vises på varen når den er gemt.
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

Vil du have appen installeret som en rigtig app med eget ikon på udvalgte telefoner, så se [app/BYG-IPHONE-APP.md](app/BYG-IPHONE-APP.md).

Log ind i appen med:
- **Server:** computerens IP-adresse og Djangos port 8000, fx `192.168.1.20:8000`. Brug ikke Expo-adressen med port 8081, den er kun til at åbne appen.
  (find IP'en på Mac med `ipconfig getifaddr en0`, på Windows med `ipconfig`)
- **Brugernavn og adgangskode:** en bruger fra Django admin

### Sådan virker appen
- **Hjem** er startsiden med overblik over dit lager: antal varer og stk., udsolgte og næsten udsolgte varer (højst 2 stk.), dine seneste udtag og en stor **Scan vare**-knap.
- **Alle varer hentes automatisk ned på telefonen**, når appen starter, hvert minut og når du åbner den igen. Tryk på linjen øverst, eller træk ned i varelisten, for at hente med det samme.
- **Scan** en vare, når du tager den fra hylden. Vælg antal og tryk "Tag". Antallet trækkes fra lageret, og udtaget logges med bruger og tidspunkt.
- **Uden net** virker scanning stadig ud fra de gemte varer. Udtag gemmes på telefonen og sendes automatisk, når der er forbindelse igen. Det samme udtag tælles aldrig to gange.
- Hvis serveren afviser et udtag (fx ikke nok på lager), vises det øverst i appen.
- **Mit lager:** vælg dit lager under Menu → Mit lager. Varelisten viser så dit lager, og appen advarer, hvis du scanner en vare fra et andet lager.
- **Varer**-fanen viser alle varer med antal. Vælg lager og kategori med knapperne øverst, eller søg efter navn, kategori, kode, placering, serienr. eller RMA-nr.
- **RMA**-fanen (eller "Opret RMA-sag" på Hjem): opret en RMA-sag med hvor fejlen er sket, en beskrivelse og de defekte varer. Varer tilføjes ved at scanne dem, søge dem frem eller skrive et produktnavn ("+ Andet"). Fanen viser også dine egne sager og deres status. Det kræver net at oprette en sag.
- **Menu**-fanen har **Bruger** (dine oplysninger, dine seneste udtag og "Log ud"), **Hjælp** og **Om** (version og server).

I admin kan du se alle udtag under **Udtag**, og de seneste udtag på hver vare.

## API

Alle kald undtagen login kræver headeren `Authorization: Token <token>`.

| Metode | Sti | Beskrivelse |
|---|---|---|
| POST | `/api/login/` | `{"username", "password"}` → `{"token"}` |
| GET | `/api/lokationer/` | Aktive lagerlokationer |
| GET | `/api/varer/` | Alle varer |
| GET | `/api/varer/<kode>/` | Varen med koden (navn, lokation, kategori, antal, placering, serienr, rmanr, beskrivelse) eller 404 |
| POST | `/api/udtag/` | `{"kode", "antal", "klient_id", "tidspunkt"?}` trækker fra lageret. Samme `klient_id` tælles kun én gang. 409 hvis der ikke er nok |
| GET | `/api/mig/` | Hvem er logget ind |
| GET | `/api/rma/` | Dine egne RMA-sager med varer og status |
| POST | `/api/rma/` | `{"klient_id", "sted", "lokation_id"?, "beskrivelse", "linjer": [{"kode"?, "produktnavn"?, "serienr"?, "antal"}]}` opretter en RMA-sag. Samme `klient_id` giver den samme sag |

## Tests

```bash
cd backend && python manage.py test
cd app && npx tsc --noEmit
```

## Senere

- **Drift:** sæt `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0` og `DJANGO_ALLOWED_HOSTS` og kør bag HTTPS.
  En rigtig app-build (App Store/TestFlight) kræver HTTPS til serveren.
- **Installér appen på iPhone (gratis via Mac/Xcode, eller på udvalgte telefoner uden App Store) og Android:** se [app/BYG-IPHONE-APP.md](app/BYG-IPHONE-APP.md).
