import secrets

from django.db import models

# Tegn uden forvekslinger (ingen 0/O, 1/I/L)
KODE_TEGN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def ny_kode():
    return "".join(secrets.choice(KODE_TEGN) for _ in range(8))


class Kategori(models.Model):
    navn = models.CharField(max_length=100, unique=True)

    class Meta:
        ordering = ["navn"]
        verbose_name = "kategori"
        verbose_name_plural = "kategorier"

    def __str__(self):
        return self.navn


class Lokation(models.Model):
    """Et lager, fx i en bestemt by. Lukkede lagre markeres som inaktive i stedet for at slettes."""

    navn = models.CharField(max_length=100, unique=True)
    by = models.CharField(max_length=100, blank=True)
    adresse = models.CharField(max_length=200, blank=True)
    aktiv = models.BooleanField(
        default=True, help_text="Fjern fluebenet når lageret lukker. Varerne bevares."
    )

    class Meta:
        ordering = ["navn"]
        verbose_name = "lagerlokation"
        verbose_name_plural = "lagerlokationer"

    def __str__(self):
        return self.navn if self.aktiv else f"{self.navn} (lukket)"


class Vare(models.Model):
    navn = models.CharField(max_length=200)
    kategori = models.ForeignKey(
        Kategori,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="varer",
    )
    lokation = models.ForeignKey(
        Lokation,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="varer",
        verbose_name="lagerlokation",
    )
    antal = models.IntegerField(default=0)
    beskrivelse = models.TextField(blank=True)
    placering = models.CharField(max_length=100, blank=True)
    serienr = models.CharField("serienr.", max_length=100, blank=True)
    rmanr = models.CharField("RMA-nr.", max_length=100, blank=True, default="")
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


class Udtag(models.Model):
    """Registrering af at nogen har taget varer fra lageret."""

    vare = models.ForeignKey(Vare, on_delete=models.CASCADE, related_name="udtag")
    antal = models.PositiveIntegerField()
    bruger = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True
    )
    tidspunkt = models.DateTimeField(help_text="Hvornår varen blev taget (fra telefonen).")
    modtaget = models.DateTimeField(auto_now_add=True)
    klient_id = models.CharField(
        max_length=64,
        unique=True,
        help_text="Unikt id fra telefonen, så samme udtag ikke tælles to gange.",
    )

    class Meta:
        ordering = ["-tidspunkt"]
        verbose_name = "udtag"
        verbose_name_plural = "udtag"

    def __str__(self):
        return f"{self.antal} × {self.vare.navn}"


class RMASag(models.Model):
    """En fejlmelding (RMA) med en eller flere defekte varer, der skal retur."""

    class Status(models.TextChoices):
        NY = "ny", "Ny"
        SENDT = "sendt", "Sendt retur"
        AFSLUTTET = "afsluttet", "Afsluttet"

    sted = models.CharField(
        "hvor er fejlen sket", max_length=200, help_text="Fx station, sporskifte eller adresse."
    )
    lokation = models.ForeignKey(
        Lokation,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rma_sager",
        verbose_name="lager",
    )
    beskrivelse = models.TextField("beskrivelse af fejlen")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NY)
    leverandoer_rmanr = models.CharField(
        "leverandørens RMA-nr.",
        max_length=100,
        blank=True,
        help_text="Udfyldes når leverandøren har givet et RMA-nummer.",
    )
    oprettet_af = models.ForeignKey(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rma_sager",
        verbose_name="oprettet af",
    )
    oprettet = models.DateTimeField(auto_now_add=True)
    opdateret = models.DateTimeField(auto_now=True)
    klient_id = models.CharField(
        max_length=64,
        unique=True,
        null=True,
        blank=True,
        editable=False,
        help_text="Id fra telefonen, så samme sag ikke oprettes to gange.",
    )

    class Meta:
        ordering = ["-oprettet"]
        verbose_name = "RMA-sag"
        verbose_name_plural = "RMA-sager"

    @property
    def nummer(self):
        return f"RMA-{self.pk:04d}" if self.pk else "Ny RMA-sag"

    def __str__(self):
        return f"{self.nummer} · {self.sted}"


class RMALinje(models.Model):
    """En vare på en RMA-sag. Knyttet til en vare i lageret, hvis den findes der."""

    sag = models.ForeignKey(RMASag, on_delete=models.CASCADE, related_name="linjer")
    vare = models.ForeignKey(
        Vare, on_delete=models.SET_NULL, null=True, blank=True, related_name="rma_linjer"
    )
    produktnavn = models.CharField("produkt", max_length=200)
    serienr = models.CharField("serienr.", max_length=100, blank=True)
    antal = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["id"]
        verbose_name = "vare på RMA-sag"
        verbose_name_plural = "varer på RMA-sagen"

    def __str__(self):
        return f"{self.antal} × {self.produktnavn}"
