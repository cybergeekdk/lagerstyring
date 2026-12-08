import base64

from django.contrib import admin
from django.http import HttpResponse
from django.utils.html import format_html

from .models import Vare
from .qr import etiketter_pdf, qr_png


@admin.register(Vare)
class VareAdmin(admin.ModelAdmin):
    list_display = ("navn", "antal", "placering", "kode", "opdateret")
    list_editable = ("antal",)
    search_fields = ("navn", "kode", "placering", "beskrivelse")
    list_filter = ("placering",)
    readonly_fields = ("qr_kode", "oprettet", "opdateret")
    fields = (
        "navn",
        "antal",
        "placering",
        "beskrivelse",
        "kode",
        "qr_kode",
        "oprettet",
        "opdateret",
    )
    actions = ["print_etiketter"]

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
        pdf = etiketter_pdf(queryset.order_by("navn"))
        svar = HttpResponse(pdf, content_type="application/pdf")
        svar["Content-Disposition"] = 'inline; filename="qr-etiketter.pdf"'
        return svar


admin.site.site_header = "Lagerstyring"
admin.site.site_title = "Lagerstyring"
admin.site.index_title = "Administration"
