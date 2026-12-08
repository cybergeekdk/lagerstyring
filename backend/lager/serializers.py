from rest_framework import serializers

from .models import Vare


class VareSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vare
        fields = ["id", "navn", "antal", "placering", "beskrivelse", "kode", "opdateret"]
        read_only_fields = fields
