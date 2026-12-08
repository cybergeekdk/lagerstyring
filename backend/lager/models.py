import secrets

from django.db import models

# Tegn uden forvekslinger (ingen 0/O, 1/I/L)
KODE_TEGN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def ny_kode():
    return "".join(secrets.choice(KODE_TEGN) for _ in range(8))


class Vare(models.Model):
    navn = models.CharField(max_length=200)
    antal = models.IntegerField(default=0)
    beskrivelse = models.TextField(blank=True)
    placering = models.CharField(max_length=100, blank=True)
    kode = models.CharField(
        max_length=32,
        unique=True,
        default=ny_kode,
        help_text="Koden der står i QR-koden. Oprettes automatisk.",
    )
    oprettet = models.DateTimeField(auto_now_add=True)
    opdateret = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["navn"]
        verbose_name = "vare"
        verbose_name_plural = "varer"

    def __str__(self):
        return f"{self.navn} ({self.kode})"
