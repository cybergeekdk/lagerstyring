from django import forms
from django.db.models import Q

from lager.models import Kategori, Lokation, Vare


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
