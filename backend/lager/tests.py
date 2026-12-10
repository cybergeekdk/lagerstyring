from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .models import Kategori, Lokation, Udtag, Vare
from .qr import etiketter_pdf


class VareApiTest(TestCase):
    def setUp(self):
        self.bruger = User.objects.create_user("lager", password="hemmelig123")
        self.vare = Vare.objects.create(navn="Skruer 4x40", antal=120)
        self.client = APIClient()

    def test_kode_oprettes_automatisk(self):
        self.assertEqual(len(self.vare.kode), 8)

    def test_kraever_login(self):
        r = self.client.get(f"/api/varer/{self.vare.kode}/")
        self.assertEqual(r.status_code, 401)

    def test_login_og_opslag(self):
        r = self.client.post(
            "/api/login/", {"username": "lager", "password": "hemmelig123"}
        )
        self.assertEqual(r.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION="Token " + r.data["token"])
        r = self.client.get(f"/api/varer/{self.vare.kode.lower()}/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["navn"], "Skruer 4x40")
        self.assertEqual(r.data["antal"], 120)

    def test_ukendt_kode(self):
        token = Token.objects.create(user=self.bruger)
        self.client.credentials(HTTP_AUTHORIZATION="Token " + token.key)
        r = self.client.get("/api/varer/FINDESIKKE/")
        self.assertEqual(r.status_code, 404)


class AdminTest(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser("admin", "a@example.com", "pw")
        self.client.force_login(self.admin)
        self.varer = [Vare.objects.create(navn=f"Vare {i}", antal=i) for i in range(30)]

    def test_vare_side_viser_qr(self):
        r = self.client.get(reverse("admin:lager_vare_change", args=[self.varer[0].pk]))
        self.assertContains(r, "data:image/png;base64,")

    def test_print_etiketter(self):
        r = self.client.post(
            reverse("admin:lager_vare_changelist"),
            {
                "action": "print_etiketter",
                "_selected_action": [v.pk for v in self.varer],
            },
        )
        self.assertEqual(r["Content-Type"], "application/pdf")
        self.assertTrue(r.content.startswith(b"%PDF"))

    def test_pdf_flere_sider(self):
        self.assertIn(b"/Count 2", etiketter_pdf(Vare.objects.all()))


class UdtagTest(TestCase):
    def setUp(self):
        self.bruger = User.objects.create_user("lager", password="x")
        self.vare = Vare.objects.create(navn="Skruer", antal=10)
        self.client = APIClient()
        self.client.force_authenticate(self.bruger)

    def tag(self, antal, klient_id="a1"):
        return self.client.post(
            "/api/udtag/",
            {"kode": self.vare.kode, "antal": antal, "klient_id": klient_id},
            format="json",
        )

    def test_alle_varer(self):
        r = self.client.get("/api/varer/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data[0]["kode"], self.vare.kode)

    def test_udtag_traekker_fra_og_logger(self):
        r = self.tag(3)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["vare"]["antal"], 7)
        self.vare.refresh_from_db()
        self.assertEqual(self.vare.antal, 7)
        u = Udtag.objects.get()
        self.assertEqual((u.antal, u.bruger), (3, self.bruger))

    def test_samme_klient_id_kun_en_gang(self):
        self.tag(3)
        r = self.tag(3)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data["allerede_registreret"])
        self.vare.refresh_from_db()
        self.assertEqual(self.vare.antal, 7)

    def test_ikke_nok_paa_lager(self):
        r = self.tag(11)
        self.assertEqual(r.status_code, 409)
        self.vare.refresh_from_db()
        self.assertEqual(self.vare.antal, 10)

    def test_ugyldigt_antal(self):
        self.assertEqual(self.tag(0).status_code, 400)

    def test_admin_viser_udtag(self):
        self.tag(2)
        admin_bruger = User.objects.create_superuser("admin", "a@example.com", "pw")
        self.client.force_login(admin_bruger)
        r = self.client.get(reverse("admin:lager_vare_change", args=[self.vare.pk]))
        self.assertContains(r, "Seneste udtag")
        r = self.client.get(reverse("admin:lager_udtag_changelist"))
        self.assertEqual(r.status_code, 200)


class MigTest(TestCase):
    def test_mig_med_seneste_udtag(self):
        bruger = User.objects.create_user("ole", password="x", first_name="Ole", last_name="Hansen")
        anden = User.objects.create_user("eva", password="x")
        vare = Vare.objects.create(navn="Skruer", antal=10)
        c = APIClient()
        for b, kid in ((bruger, "1"), (anden, "2")):
            c.force_authenticate(b)
            c.post("/api/udtag/", {"kode": vare.kode, "antal": 1, "klient_id": kid}, format="json")
        c.force_authenticate(bruger)
        r = c.get("/api/mig/")
        self.assertEqual(r.data["navn"], "Ole Hansen")
        self.assertFalse(r.data["admin"])
        self.assertEqual(len(r.data["seneste_udtag"]), 1)
        self.assertEqual(r.data["seneste_udtag"][0]["vare"], "Skruer")


class SerienrTest(TestCase):
    def test_serienr_i_api_og_kun_laesning(self):
        bruger = User.objects.create_user("ole", password="x")
        vare = Vare.objects.create(navn="Boremaskine", antal=1, serienr="SN-123")
        c = APIClient()
        c.force_authenticate(bruger)
        self.assertEqual(c.get("/api/varer/").data[0]["serienr"], "SN-123")
        self.assertEqual(c.get(f"/api/varer/{vare.kode}/").data["serienr"], "SN-123")
        # Ingen API-sti kan ændre en vare
        r = c.patch(f"/api/varer/{vare.kode}/", {"serienr": "X"}, format="json")
        self.assertEqual(r.status_code, 405)
        vare.refresh_from_db()
        self.assertEqual(vare.serienr, "SN-123")


class KategoriTest(TestCase):
    def test_kategori_i_api(self):
        bruger = User.objects.create_user("ole", password="x")
        vaerktoej = Kategori.objects.create(navn="Værktøj")
        Vare.objects.create(navn="Boremaskine", antal=1, kategori=vaerktoej)
        Vare.objects.create(navn="Løs vare", antal=1)
        c = APIClient()
        c.force_authenticate(bruger)
        data = {v["navn"]: v["kategori"] for v in c.get("/api/varer/").data}
        self.assertEqual(data, {"Boremaskine": "Værktøj", "Løs vare": ""})

    def test_slet_kategori_beholder_varen(self):
        k = Kategori.objects.create(navn="Midlertidig")
        v = Vare.objects.create(navn="X", antal=1, kategori=k)
        k.delete()
        v.refresh_from_db()
        self.assertIsNone(v.kategori)

    def test_admin_sider(self):
        admin_bruger = User.objects.create_superuser("admin", "a@example.com", "pw")
        self.client.force_login(admin_bruger)
        k = Kategori.objects.create(navn="Værktøj")
        Vare.objects.create(navn="Boremaskine", antal=1, kategori=k)
        r = self.client.get(reverse("admin:lager_kategori_changelist"))
        self.assertContains(r, "Værktøj")
        r = self.client.get(reverse("admin:lager_vare_changelist") + f"?kategori__id__exact={k.pk}")
        self.assertContains(r, "Boremaskine")


class RmanrTest(TestCase):
    def test_rmanr_tom_som_standard_og_kun_laesning(self):
        bruger = User.objects.create_user("ole", password="x")
        tom = Vare.objects.create(navn="Uden RMA", antal=1)
        self.assertEqual(tom.rmanr, "")
        vare = Vare.objects.create(navn="Defekt modul", antal=1, rmanr="RMA-2026-AB12")
        c = APIClient()
        c.force_authenticate(bruger)
        data = {v["navn"]: v["rmanr"] for v in c.get("/api/varer/").data}
        self.assertEqual(data, {"Uden RMA": "", "Defekt modul": "RMA-2026-AB12"})
        r = c.patch(f"/api/varer/{vare.kode}/", {"rmanr": "X"}, format="json")
        self.assertEqual(r.status_code, 405)


class LokationTest(TestCase):
    def setUp(self):
        self.bruger = User.objects.create_user("ole", password="x")
        self.aarhus = Lokation.objects.create(navn="Aarhus", by="Aarhus")
        self.lukket = Lokation.objects.create(navn="Odense", by="Odense", aktiv=False)
        self.vare = Vare.objects.create(navn="Balise", antal=2, lokation=self.aarhus)
        self.c = APIClient()
        self.c.force_authenticate(self.bruger)

    def test_api(self):
        v = self.c.get("/api/varer/").data[0]
        self.assertEqual((v["lokation"], v["lokation_id"]), ("Aarhus", self.aarhus.pk))
        navne = [l["navn"] for l in self.c.get("/api/lokationer/").data]
        self.assertEqual(navne, ["Aarhus"])  # lukkede vises ikke

    def test_kan_ikke_slette_lokation_med_varer(self):
        from django.db.models import ProtectedError

        with self.assertRaises(ProtectedError):
            self.aarhus.delete()

    def test_admin_kun_aktive_kan_vaelges(self):
        admin_bruger = User.objects.create_superuser("admin", "a@example.com", "pw")
        self.client.force_login(admin_bruger)
        r = self.client.get(reverse("admin:lager_vare_add"))
        self.assertContains(r, "Aarhus")
        self.assertNotContains(r, "Odense (lukket)")
        r = self.client.get(reverse("admin:lager_lokation_changelist"))
        self.assertContains(r, "Odense")

    def test_etiket_med_lokation(self):
        self.assertTrue(etiketter_pdf(Vare.objects.select_related("lokation")).startswith(b"%PDF"))


class RMAApiTest(TestCase):
    def setUp(self):
        from .models import RMASag  # noqa: F401

        self.bruger = User.objects.create_user("tekniker", password="pw")
        self.lager = Lokation.objects.create(navn="Fredericia")
        self.vare = Vare.objects.create(navn="Balise", antal=4, lokation=self.lager)
        self.client = APIClient()
        self.client.force_authenticate(self.bruger)

    def data(self, **kw):
        d = {
            "klient_id": "rma-1",
            "sted": "Kolding st., spor 2",
            "lokation_id": self.lager.pk,
            "beskrivelse": "Balisen svarer ikke efter lynnedslag.",
            "linjer": [
                {"kode": self.vare.kode.lower(), "antal": 2, "serienr": "SN-1"},
                {"produktnavn": "Kabelsko 16 mm", "antal": 10},
            ],
        }
        d.update(kw)
        return d

    def test_opret_sag_med_flere_varer(self):
        from .models import RMASag

        r = self.client.post("/api/rma/", self.data(), format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["nummer"], f"RMA-{r.data['id']:04d}")
        self.assertEqual(r.data["status"], "ny")
        self.assertEqual(r.data["lokation"], "Fredericia")
        self.assertEqual(
            [(l["produktnavn"], l["kode"], l["antal"]) for l in r.data["linjer"]],
            [("Balise", self.vare.kode, 2), ("Kabelsko 16 mm", "", 10)],
        )
        sag = RMASag.objects.get()
        self.assertEqual(sag.oprettet_af, self.bruger)
        # Lagerbeholdningen røres ikke
        self.vare.refresh_from_db()
        self.assertEqual(self.vare.antal, 4)

    def test_samme_klient_id_opretter_ikke_to_gange(self):
        from .models import RMASag

        self.client.post("/api/rma/", self.data(), format="json")
        r = self.client.post("/api/rma/", self.data(), format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(RMASag.objects.count(), 1)

    def test_kraever_varer_sted_og_beskrivelse(self):
        r = self.client.post("/api/rma/", self.data(linjer=[]), format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/rma/", self.data(sted="", beskrivelse=""), format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("sted", r.data)
        r = self.client.post("/api/rma/", self.data(linjer=[{"antal": 1}]), format="json")
        self.assertEqual(r.status_code, 400)

    def test_liste_viser_kun_egne_sager(self):
        self.client.post("/api/rma/", self.data(), format="json")
        anden = User.objects.create_user("anden", password="pw")
        self.client.force_authenticate(anden)
        self.assertEqual(self.client.get("/api/rma/").data, [])
        self.client.force_authenticate(self.bruger)
        self.assertEqual(len(self.client.get("/api/rma/").data), 1)
