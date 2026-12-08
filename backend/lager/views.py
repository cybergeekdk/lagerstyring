from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Lokation, Udtag, Vare
from .serializers import LokationSerializer, UdtagInputSerializer, VareSerializer


@api_view(["GET"])
def alle_varer(request):
    """Alle varer, så telefonen kan have dem lokalt."""
    return Response(VareSerializer(Vare.objects.select_related("kategori", "lokation"), many=True).data)


@api_view(["GET"])
def lokationer(request):
    """Aktive lagerlokationer."""
    return Response(LokationSerializer(Lokation.objects.filter(aktiv=True), many=True).data)


@api_view(["GET"])
def vare_efter_kode(request, kode):
    """Slå en vare op ud fra koden i QR-koden."""
    vare = get_object_or_404(Vare, kode__iexact=kode.strip())
    return Response(VareSerializer(vare).data)


@api_view(["POST"])
def udtag(request):
    """Registrér at varer er taget fra lageret.

    Samme klient_id to gange tælles kun én gang, så telefonen trygt kan sende igen.
    """
    ind = UdtagInputSerializer(data=request.data)
    ind.is_valid(raise_exception=True)
    d = ind.validated_data

    with transaction.atomic():
        eksisterende = Udtag.objects.filter(klient_id=d["klient_id"]).first()
        if eksisterende:
            return Response(
                {"vare": VareSerializer(eksisterende.vare).data, "allerede_registreret": True}
            )
        vare = get_object_or_404(
            Vare.objects.select_for_update(), kode__iexact=d["kode"].strip()
        )
        if d["antal"] > vare.antal:
            return Response(
                {
                    "fejl": f"Der er kun {vare.antal} stk. af {vare.navn} på lager.",
                    "vare": VareSerializer(vare).data,
                },
                status=status.HTTP_409_CONFLICT,
            )
        vare.antal -= d["antal"]
        vare.save(update_fields=["antal", "opdateret"])
        Udtag.objects.create(
            vare=vare,
            antal=d["antal"],
            bruger=request.user,
            tidspunkt=d.get("tidspunkt") or timezone.now(),
            klient_id=d["klient_id"],
        )
    return Response({"vare": VareSerializer(vare).data}, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def mig(request):
    """Oplysninger om den bruger der er logget ind, og brugerens seneste udtag."""
    u = request.user
    seneste = (
        Udtag.objects.filter(bruger=u).select_related("vare").order_by("-tidspunkt")[:20]
    )
    return Response(
        {
            "brugernavn": u.get_username(),
            "navn": u.get_full_name(),
            "email": u.email,
            "admin": u.is_staff,
            "seneste_udtag": [
                {
                    "tidspunkt": x.tidspunkt,
                    "antal": x.antal,
                    "vare": x.vare.navn,
                    "kode": x.vare.kode,
                }
                for x in seneste
            ],
        }
    )
