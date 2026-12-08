from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Vare
from .serializers import VareSerializer


@api_view(["GET"])
def vare_efter_kode(request, kode):
    """Slå en vare op ud fra koden i QR-koden."""
    vare = get_object_or_404(Vare, kode__iexact=kode.strip())
    return Response(VareSerializer(vare).data)


@api_view(["GET"])
def mig(request):
    return Response({"brugernavn": request.user.get_username()})
