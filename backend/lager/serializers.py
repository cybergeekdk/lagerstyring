from rest_framework import serializers

from .models import Lokation, RMALinje, RMASag, Vare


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


class RMALinjeSerializer(serializers.ModelSerializer):
    kode = serializers.CharField(source="vare.kode", default="", read_only=True)

    class Meta:
        model = RMALinje
        fields = ["produktnavn", "kode", "serienr", "antal"]


class RMASagSerializer(serializers.ModelSerializer):
    nummer = serializers.CharField(read_only=True)
    status_tekst = serializers.CharField(source="get_status_display", read_only=True)
    lokation = serializers.CharField(source="lokation.navn", default="", read_only=True)
    oprettet_af = serializers.CharField(source="oprettet_af.username", default="", read_only=True)
    linjer = RMALinjeSerializer(many=True, read_only=True)

    class Meta:
        model = RMASag
        fields = [
            "id", "nummer", "sted", "lokation", "lokation_id", "beskrivelse", "status",
            "status_tekst", "leverandoer_rmanr", "oprettet_af", "oprettet", "linjer",
        ]
        read_only_fields = fields


class RMALinjeInputSerializer(serializers.Serializer):
    kode = serializers.CharField(max_length=32, required=False, allow_blank=True)
    produktnavn = serializers.CharField(max_length=200, required=False, allow_blank=True)
    serienr = serializers.CharField(max_length=100, required=False, allow_blank=True)
    antal = serializers.IntegerField(min_value=1, max_value=100000)

    def validate(self, d):
        kode = (d.get("kode") or "").strip()
        d["vare"] = Vare.objects.filter(kode__iexact=kode).first() if kode else None
        navn = (d.get("produktnavn") or "").strip() or (d["vare"].navn if d["vare"] else "")
        if not navn:
            raise serializers.ValidationError("Angiv et produktnavn eller scan en vare.")
        d["produktnavn"] = navn
        return d


class RMASagInputSerializer(serializers.Serializer):
    klient_id = serializers.CharField(max_length=64)
    sted = serializers.CharField(max_length=200)
    lokation_id = serializers.IntegerField(required=False, allow_null=True)
    beskrivelse = serializers.CharField()
    linjer = RMALinjeInputSerializer(many=True, allow_empty=False)

    def validate_lokation_id(self, v):
        if v is not None and not Lokation.objects.filter(pk=v).exists():
            raise serializers.ValidationError("Ukendt lager.")
        return v
