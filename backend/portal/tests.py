import json

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from lager.models import Kategori, Lokation, Udtag, Vare

HX = {"HTTP_HX_REQUEST": "true"}


class PortalTest(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user("admin", password="pw", is_staff=True)
        self.lager = Lokation.objects.create(navn="Fredericia")
        self.kat = Kategori.objects.create(navn="Kabler")
        self.vare = Vare.objects.create(navn="Kabel", antal=3, lokation=self.lager, kategori=self.kat)
        self.client.force_login(self.admin)

    def test_kraever_staff(self):
        self.client.logout()
        svar = self.client.get(reverse("portal:dashboard"))
        self.assertRedirects(svar, reverse("portal:login") + "?next=/portal/")
        User.objects.create_user("app", password="pw")
        svar = self.client.post(reverse("portal:login"), {"username": "app", "password": "pw"})
        self.assertContains(svar, "ikke adgang til admin-portalen")

    def test_sider_vises(self):
        Udtag.objects.create(vare=self.vare, antal=1, bruger=self.admin, tidspunkt=timezone.now(), klient_id="a")
        for navn in ["dashboard", "varer", "lagre", "kategorier", "udtag"]:
            with self.subTest(navn):
                self.assertEqual(self.client.get(reverse(f"portal:{navn}")).status_code, 200)

    def test_varer_filter_giver_kun_tabel(self):
        Vare.objects.create(navn="Skruer", antal=0)
        svar = self.client.get(reverse("portal:varer"), {"status": "udsolgt"}, HTTP_HX_TARGET="vare-tabel", **HX)
        self.assertContains(svar, "Skruer")
        self.assertNotContains(svar, "Kabel")
        self.assertNotContains(svar, "<html")

    def test_antal_plus_minus_aldrig_under_nul(self):
        url = reverse("portal:vare_antal", args=[self.vare.pk])
        self.client.post(url, {"delta": 1}, **HX)
        self.vare.refresh_from_db()
        self.assertEqual(self.vare.antal, 4)
        for _ in range(6):
            self.client.post(url, {"delta": -1}, **HX)
        self.vare.refresh_from_db()
        self.assertEqual(self.vare.antal, 0)

    def test_opret_vare_lukker_dialog(self):
        svar = self.client.post(reverse("portal:vare_ny"), {"navn": "Ny", "antal": 2, "lokation": self.lager.pk}, **HX)
        self.assertEqual(svar.status_code, 204)
        events = json.loads(svar["HX-Trigger"])
        self.assertTrue(events["lukModal"] and events["varerOpdateret"])
        self.assertTrue(Vare.objects.filter(navn="Ny").exists())

    def test_ugyldig_vare_viser_fejl(self):
        svar = self.client.post(reverse("portal:vare_ny"), {"navn": "", "antal": 1}, **HX)
        self.assertEqual(svar.status_code, 200)
        self.assertContains(svar, "class=\"fejl\"")

    def test_lukket_lager_kan_ikke_vaelges_til_ny_vare(self):
        Lokation.objects.create(navn="Odense", aktiv=False)
        svar = self.client.get(reverse("portal:vare_ny"), **HX)
        self.assertNotContains(svar, "Odense")

    def test_lager_med_varer_kan_ikke_slettes(self):
        self.client.post(reverse("portal:lager_slet", args=[self.lager.pk]), **HX)
        self.assertTrue(Lokation.objects.filter(pk=self.lager.pk).exists())

    def test_kategori_opret_omdoeb_slet(self):
        self.client.post(reverse("portal:kategorier"), {"navn": "Værktøj"}, **HX)
        k = Kategori.objects.get(navn="Værktøj")
        self.client.post(reverse("portal:kategori_ret", args=[k.pk]), {f"k{k.pk}-navn": "Værktøj og udstyr"}, **HX)
        k.refresh_from_db()
        self.assertEqual(k.navn, "Værktøj og udstyr")
        self.client.post(reverse("portal:kategori_slet", args=[self.kat.pk]), **HX)
        self.vare.refresh_from_db()
        self.assertIsNone(self.vare.kategori)

    def test_etiketter_og_csv(self):
        svar = self.client.get(reverse("portal:etiketter"), {"id": self.vare.pk})
        self.assertEqual(svar["Content-Type"], "application/pdf")
        Udtag.objects.create(vare=self.vare, antal=2, bruger=self.admin, tidspunkt=timezone.now(), klient_id="b")
        svar = self.client.get(reverse("portal:udtag_csv"))
        self.assertIn("Kabel", svar.content.decode("utf-8-sig"))


class RMAPortalTest(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user("admin", password="pw", is_staff=True)
        self.lager = Lokation.objects.create(navn="Fredericia")
        self.vare = Vare.objects.create(navn="Balise", antal=3, lokation=self.lager)
        self.client.force_login(self.admin)

    def post_data(self, linjer, **kw):
        d = {
            "sag-sted": "Kolding st.",
            "sag-lokation": self.lager.pk,
            "sag-status": "ny",
            "sag-beskrivelse": "Virker ikke",
            "sag-leverandoer_rmanr": "",
            "linje-TOTAL_FORMS": len(linjer),
            "linje-INITIAL_FORMS": 0,
            "linje-MIN_NUM_FORMS": 1,
            "linje-MAX_NUM_FORMS": 1000,
        }
        for i, l in enumerate(linjer):
            for k, v in l.items():
                d[f"linje-{i}-{k}"] = v
        d.update(kw)
        return d

    def test_ny_dialog_og_liste(self):
        from lager.models import RMASag

        self.assertContains(self.client.get(reverse("portal:rma_ny"), **HX), "Ny RMA-sag")
        svar = self.client.get(reverse("portal:rma_ny"), {"vare": self.vare.pk}, **HX)
        self.assertContains(svar, f'value="Balise ({self.vare.kode})"')
        self.assertEqual(self.client.get(reverse("portal:rma")).status_code, 200)
        self.assertContains(self.client.get(reverse("portal:dashboard")), "Åbne RMA-sager")
        self.assertEqual(RMASag.objects.count(), 0)

    def test_opret_med_flere_varer(self):
        from lager.models import RMASag

        svar = self.client.post(
            reverse("portal:rma_ny"),
            self.post_data(
                [
                    {"produkt": f"Balise ({self.vare.kode})", "serienr": "SN9", "antal": 2},
                    {"produkt": "Ukendt modul", "serienr": "", "antal": 1},
                    {"produkt": "Fjernet", "serienr": "", "antal": 1, "DELETE": "on"},
                ]
            ),
            **HX,
        )
        self.assertEqual(svar.status_code, 204)
        self.assertIn("rmaOpdateret", json.loads(svar["HX-Trigger"]))
        sag = RMASag.objects.get()
        self.assertEqual(sag.oprettet_af, self.admin)
        linjer = list(sag.linjer.all())
        self.assertEqual([(l.produktnavn, l.vare_id, l.antal) for l in linjer],
                         [("Balise", self.vare.pk, 2), ("Ukendt modul", None, 1)])
        # Listen og søgning efter nummer
        svar = self.client.get(reverse("portal:rma"), {"q": sag.nummer}, HTTP_HX_TARGET="rma-tabel", **HX)
        self.assertContains(svar, "Ukendt modul")

    def test_kraever_mindst_en_vare(self):
        from lager.models import RMASag

        svar = self.client.post(reverse("portal:rma_ny"), self.post_data([]), **HX)
        self.assertContains(svar, "Tilføj mindst én vare")
        self.assertEqual(RMASag.objects.count(), 0)

    def test_ret_status_og_slet(self):
        from lager.models import RMALinje, RMASag

        sag = RMASag.objects.create(sted="Vejle", beskrivelse="x")
        linje = RMALinje.objects.create(sag=sag, vare=self.vare, produktnavn="Balise", antal=1)
        self.assertContains(self.client.get(reverse("portal:rma_ret", args=[sag.pk]), **HX), sag.nummer)
        d = self.post_data(
            [{"id": linje.pk, "sag": sag.pk, "produkt": f"Balise ({self.vare.kode})", "serienr": "", "antal": 3}],
            **{"sag-status": "sendt", "sag-leverandoer_rmanr": "LEV-77", "linje-INITIAL_FORMS": 1},
        )
        self.assertEqual(self.client.post(reverse("portal:rma_ret", args=[sag.pk]), d, **HX).status_code, 204)
        sag.refresh_from_db()
        linje.refresh_from_db()
        self.assertEqual((sag.status, sag.leverandoer_rmanr, linje.antal), ("sendt", "LEV-77", 3))
        self.client.post(reverse("portal:rma_slet", args=[sag.pk]), **HX)
        self.assertFalse(RMASag.objects.exists())
