from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Lokation, RMALinje, RMASag, Udtag, Vare
from .serializers import (
    LokationSerializer,
    RMASagInputSerializer,
    RMASagSerializer,
    UdtagInputSerializer,
    VareSerializer,
)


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


def rma_qs():
    return RMASag.objects.select_related("lokation", "oprettet_af").prefetch_related(
        "linjer__vare"
    )


@api_view(["GET", "POST"])
def rma(request):
    """GET: brugerens egne RMA-sager. POST: opret en ny sag med en eller flere varer.

    Samme klient_id to gange giver den allerede oprettede sag, så telefonen trygt kan sende igen.
    """
    if request.method == "GET":
        sager = rma_qs().filter(oprettet_af=request.user)[:50]
        return Response(RMASagSerializer(sager, many=True).data)

    ind = RMASagInputSerializer(data=request.data)
    ind.is_valid(raise_exception=True)
    d = ind.validated_data
    with transaction.atomic():
        sag = RMASag.objects.filter(klient_id=d["klient_id"]).first()
        if sag:
            return Response(RMASagSerializer(sag).data)
        sag = RMASag.objects.create(
            klient_id=d["klient_id"],
            sted=d["sted"].strip(),
            lokation_id=d.get("lokation_id"),
            beskrivelse=d["beskrivelse"].strip(),
            oprettet_af=request.user,
        )
        RMALinje.objects.bulk_create(
            RMALinje(
                sag=sag,
                vare=l["vare"],
                produktnavn=l["produktnavn"],
                serienr=(l.get("serienr") or "").strip(),
                antal=l["antal"],
            )
            for l in d["linjer"]
        )
    return Response(RMASagSerializer(rma_qs().get(pk=sag.pk)).data, status=status.HTTP_201_CREATED)
