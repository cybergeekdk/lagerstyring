from rest_framework import serializers

from .models import Vare


class VareSerializer(serializers.ModelSerializer):
    kategori = serializers.CharField(source="kategori.navn", default="", read_only=True)

    class Meta:
        model = Vare
        fields = ["id", "navn", "kategori", "antal", "placering", "serienr", "rmanr", "beskrivelse", "kode", "opdateret"]
        read_only_fields = fields


class UdtagInputSerializer(serializers.Serializer):
    kode = serializers.CharField(max_length=32)
    antal = serializers.IntegerField(min_value=1, max_value=100000)
    klient_id = serializers.CharField(max_length=64)
    tidspunkt = serializers.DateTimeField(required=False)
