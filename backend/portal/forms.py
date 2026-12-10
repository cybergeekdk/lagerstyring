import re

from django import forms
from django.db.models import Q

from lager.models import Kategori, Lokation, RMALinje, RMASag, Vare


class VareForm(forms.ModelForm):
    class Meta:
        model = Vare
        fields = [
            "navn",
            "lokation",
            "kategori",
            "antal",
            "placering",
            "serienr",
            "rmanr",
            "beskrivelse",
        ]
        widgets = {
            "navn": forms.TextInput(attrs={"autofocus": True, "placeholder": "Fx Balise-kabel 5 m"}),
            "placering": forms.TextInput(attrs={"placeholder": "Fx Reol 3, hylde B"}),
            "beskrivelse": forms.Textarea(attrs={"rows": 3}),
            "antal": forms.NumberInput(attrs={"min": 0}),
        }
        labels = {"navn": "Navn", "antal": "Antal på lager", "kategori": "Kategori"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Kun aktive lagre kan vælges (plus det varen allerede ligger på)
        q = Q(aktiv=True)
        if self.instance.pk and self.instance.lokation_id:
            q |= Q(pk=self.instance.lokation_id)
        self.fields["lokation"].queryset = Lokation.objects.filter(q)
        self.fields["lokation"].empty_label = "Intet lager valgt"
        self.fields["kategori"].empty_label = "Ingen kategori"


class LokationForm(forms.ModelForm):
    class Meta:
        model = Lokation
        fields = ["navn", "by", "adresse", "aktiv"]
        widgets = {
            "navn": forms.TextInput(attrs={"placeholder": "Fx Fredericia"}),
            "by": forms.TextInput(attrs={"placeholder": "By"}),
            "adresse": forms.TextInput(attrs={"placeholder": "Adresse"}),
        }
        labels = {"navn": "Navn", "by": "By", "adresse": "Adresse", "aktiv": "Aktiv"}


class KategoriForm(forms.ModelForm):
    class Meta:
        model = Kategori
        fields = ["navn"]
        widgets = {"navn": forms.TextInput(attrs={"placeholder": "Ny kategori"})}
        labels = {"navn": "Navn"}


class RMASagForm(forms.ModelForm):
    class Meta:
        model = RMASag
        fields = ["sted", "lokation", "status", "leverandoer_rmanr", "beskrivelse"]
        widgets = {
            "sted": forms.TextInput(attrs={"autofocus": True, "placeholder": "Fx Fredericia st., sporskifte 12"}),
            "beskrivelse": forms.Textarea(
                attrs={"rows": 5, "placeholder": "Hvad sker der? Hvornår opstod fejlen? Hvad er prøvet?"}
            ),
            "leverandoer_rmanr": forms.TextInput(attrs={"placeholder": "Når leverandøren har givet et"}),
        }
        labels = {
            "sted": "Hvor er fejlen sket?",
            "lokation": "Lager",
            "status": "Status",
            "leverandoer_rmanr": "Leverandørens RMA-nr.",
            "beskrivelse": "Beskrivelse af fejlen",
        }
        help_texts = {"sted": "", "leverandoer_rmanr": ""}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        q = Q(aktiv=True)
        if self.instance.pk and self.instance.lokation_id:
            q |= Q(pk=self.instance.lokation_id)
        self.fields["lokation"].queryset = Lokation.objects.filter(q)
        self.fields["lokation"].empty_label = "Intet lager"


# "Navn (KODE)" fra vare-listen kobler linjen til varen i lageret
VARE_MED_KODE = re.compile(r"^(?P<navn>.*?)\s*\((?P<kode>[A-Za-z0-9]{4,32})\)\s*$")


def vare_tekst(vare):
    return f"{vare.navn} ({vare.kode})"


class RMALinjeForm(forms.ModelForm):
    produkt = forms.CharField(
        label="Produkt",
        max_length=240,
        widget=forms.TextInput(
            attrs={"list": "rma-vareliste", "placeholder": "Søg vare eller skriv produktnavn", "autocomplete": "off"}
        ),
    )

    class Meta:
        model = RMALinje
        fields = ["serienr", "antal"]
        widgets = {
            "antal": forms.NumberInput(attrs={"min": 1, "class": "lille-tal"}),
            "serienr": forms.TextInput(attrs={"placeholder": "Valgfrit"}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        i = self.instance
        if i.pk:
            self.initial["produkt"] = vare_tekst(i.vare) if i.vare else i.produktnavn
        self.fields["antal"].min_value = 1

    def clean_produkt(self):
        tekst = self.cleaned_data["produkt"].strip()
        self._vare = None
        m = VARE_MED_KODE.match(tekst)
        if m:
            vare = Vare.objects.filter(kode__iexact=m["kode"]).first()
            if vare:
                self._vare = vare
                return vare.navn
        # Står der præcis et varenavn, kobles linjen også til varen
        fundne = list(Vare.objects.filter(navn__iexact=tekst)[:2])
        if len(fundne) == 1:
            self._vare = fundne[0]
        return tekst

    def save(self, commit=True):
        self.instance.produktnavn = self.cleaned_data["produkt"]
        self.instance.vare = self._vare
        return super().save(commit)


class RMALinjeFormSet(forms.BaseInlineFormSet):
    default_error_messages = {
        "too_few_forms": "Tilføj mindst én vare til sagen.",
    }


RMALinjer = forms.inlineformset_factory(
    RMASag,
    RMALinje,
    form=RMALinjeForm,
    formset=RMALinjeFormSet,
    extra=0,
    min_num=1,
    validate_min=True,
    can_delete=True,
)
