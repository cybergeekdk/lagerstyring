from rest_framework import serializers

from .models import Lokation, Vare


class VareSerializer(serializers.ModelSerializer):
    kategori = serializers.CharField(source="kategori.navn", default="", read_only=True)
    lokation = serializers.CharField(source="lokation.navn", default="", read_only=True)
    lokation_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Vare
        fields = ["id", "navn", "kategori", "lokation", "lokation_id", "antal", "placering", "serienr", "rmanr", "beskrivelse", "kode", "opdateret"]
        read_only_fields = fields


class UdtagInputSerializer(serializers.Serializer):
    kode = serializers.CharField(max_length=32)
    antal = serializers.IntegerField(min_value=1, max_value=100000)
    klient_id = serializers.CharField(max_length=64)
    tidspunkt = serializers.DateTimeField(required=False)


class LokationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lokation
        fields = ["id", "navn", "by", "adresse"]
        read_only_fields = fields
