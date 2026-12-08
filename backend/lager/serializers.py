from rest_framework import serializers

from .models import Vare


class VareSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vare
        fields = ["id", "navn", "antal", "placering", "serienr", "beskrivelse", "kode", "opdateret"]
        read_only_fields = fields


class UdtagInputSerializer(serializers.Serializer):
    kode = serializers.CharField(max_length=32)
    antal = serializers.IntegerField(min_value=1, max_value=100000)
    klient_id = serializers.CharField(max_length=64)
    tidspunkt = serializers.DateTimeField(required=False)
