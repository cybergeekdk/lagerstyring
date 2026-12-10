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
