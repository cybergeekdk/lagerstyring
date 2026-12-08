from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .models import Vare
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
