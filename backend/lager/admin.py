import base64

from django.contrib import admin
from django.db.models import Count, Q
from django.http import HttpResponse
from django.utils.html import format_html

from .models import Kategori, Lokation, RMALinje, RMASag, Udtag, Vare
from .qr import etiketter_pdf, qr_png


@admin.register(Lokation)
class LokationAdmin(admin.ModelAdmin):
    list_display = ("navn", "by", "adresse", "aktiv", "antal_varer")
    list_editable = ("aktiv",)
    list_filter = ("aktiv", "by")
    search_fields = ("navn", "by", "adresse")

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(_antal=Count("varer"))

    @admin.display(description="Antal varer", ordering="_antal")
    def antal_varer(self, obj):
        return obj._antal


@admin.register(Kategori)
class KategoriAdmin(admin.ModelAdmin):
    list_display = ("navn", "antal_varer")
    search_fields = ("navn",)

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(_antal=Count("varer"))

    @admin.display(description="Antal varer", ordering="_antal")
    def antal_varer(self, obj):
        return obj._antal


class UdtagInline(admin.TabularInline):
    model = Udtag
    extra = 0
    fields = ("tidspunkt", "antal", "bruger")
    readonly_fields = fields
    can_delete = False
    show_change_link = False
    max_num = 0
    verbose_name_plural = "Seneste udtag"

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("bruger")


@admin.register(Vare)
class VareAdmin(admin.ModelAdmin):
    list_display = ("navn", "lokation", "kategori", "antal", "placering", "serienr", "rmanr", "kode", "opdateret")
    list_select_related = ("kategori", "lokation")
    list_editable = ("antal",)
    search_fields = ("navn", "kode", "placering", "serienr", "rmanr", "beskrivelse", "kategori__navn", "lokation__navn", "lokation__by")
    autocomplete_fields = ("kategori",)
    list_filter = ("lokation", "kategori", "placering")
    readonly_fields = ("qr_kode", "oprettet", "opdateret")
    fields = (
        "navn",
        "lokation",
        "kategori",
        "antal",
        "placering",
        "serienr",
        "rmanr",
        "beskrivelse",
        "kode",
        "qr_kode",
        "oprettet",
        "opdateret",
    )
    actions = ["print_etiketter"]
    inlines = [UdtagInline]

    def get_form(self, request, obj=None, **kwargs):
        form = super().get_form(request, obj, **kwargs)
        # Kun aktive lagre kan vælges (plus det varen allerede ligger på)
        felt = form.base_fields.get("lokation")
        if felt is not None:
            q = Q(aktiv=True)
            if obj and obj.lokation_id:
                q |= Q(pk=obj.lokation_id)
            felt.queryset = Lokation.objects.filter(q)
        return form

    @admin.display(description="QR-kode")
    def qr_kode(self, obj):
        if not obj.pk:
            return "Vises når varen er gemt."
        data = base64.b64encode(qr_png(obj.kode, box_size=6)).decode()
        return format_html(
            '<img src="data:image/png;base64,{}" alt="QR {}" width="180">', data, obj.kode
        )

    @admin.action(description="Print QR-etiketter (PDF)")
    def print_etiketter(self, request, queryset):
        pdf = etiketter_pdf(queryset.select_related("lokation").order_by("navn"))
        svar = HttpResponse(pdf, content_type="application/pdf")
        svar["Content-Disposition"] = 'inline; filename="qr-etiketter.pdf"'
        return svar


@admin.register(Udtag)
class UdtagAdmin(admin.ModelAdmin):
    list_display = ("tidspunkt", "vare", "antal", "bruger")
    list_filter = ("bruger", "tidspunkt")
    search_fields = ("vare__navn", "vare__kode")
    date_hierarchy = "tidspunkt"
    list_select_related = ("vare", "bruger")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


class RMALinjeInline(admin.TabularInline):
    model = RMALinje
    extra = 0
    min_num = 1
    fields = ("vare", "produktnavn", "serienr", "antal")
    autocomplete_fields = ("vare",)


@admin.register(RMASag)
class RMASagAdmin(admin.ModelAdmin):
    list_display = ("nummer", "sted", "lokation", "status", "leverandoer_rmanr", "oprettet_af", "oprettet")
    list_filter = ("status", "lokation")
    search_fields = ("id", "sted", "beskrivelse", "leverandoer_rmanr", "linjer__produktnavn", "linjer__serienr")
    list_select_related = ("lokation", "oprettet_af")
    readonly_fields = ("oprettet_af", "oprettet", "opdateret")
    inlines = [RMALinjeInline]

    @admin.display(description="Nummer", ordering="id")
    def nummer(self, obj):
        return obj.nummer

    def save_model(self, request, obj, form, change):
        if not obj.oprettet_af_id:
            obj.oprettet_af = request.user
        super().save_model(request, obj, form, change)


admin.site.site_header = "Lagerstyring"
admin.site.site_title = "Lagerstyring"
admin.site.index_title = "Administration"
