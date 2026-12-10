"""Admin-portalen: Django-templates + htmx.

Fuld side ved almindelige kald, kun et udsnit (partial) når htmx spørger.
Efter en ændring sender serveren et HX-Trigger-event (fx "varerOpdateret"),
som de lister, der skal opdateres, lytter efter.
"""
import csv
import json
from datetime import timedelta

from django import forms
from django.contrib.auth import views as auth_views
from django.contrib.auth.decorators import user_passes_test
from django.contrib.auth.forms import AuthenticationForm
from django.contrib.auth.models import User
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Count, F, Max, Q, Sum
from django.db.models.deletion import ProtectedError
from django.db.models.functions import Coalesce, Greatest
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.http import require_GET, require_POST

from lager.models import Kategori, Lokation, RMASag, Udtag, Vare
from lager.qr import etiketter_pdf, qr_png

from .forms import KategoriForm, LokationForm, RMALinjer, RMASagForm, VareForm, vare_tekst

LAV_GRÆNSE = 2  # samme grænse som "næsten udsolgt" i appen
PR_SIDE = 50

kun_staff = user_passes_test(lambda u: u.is_active and u.is_staff, login_url="portal:login")


def er_htmx(request):
    return request.headers.get("HX-Request") == "true"


def med_events(svar, besked=None, luk=False, **events):
    """Sæt HX-Trigger, så siden kan vise en besked, lukke dialogen og opdatere lister."""
    data = {navn: True for navn, til in events.items() if til}
    if besked:
        data["besked"] = besked
    if luk:
        data["lukModal"] = True
    if data:
        svar["HX-Trigger"] = json.dumps(data)
    return svar


def tomt_svar(**kw):
    return med_events(HttpResponse(status=204), **kw)


# ---------------------------------------------------------------- login


class StaffLoginForm(AuthenticationForm):
    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not user.is_staff:
            raise forms.ValidationError(
                "Din bruger har ikke adgang til admin-portalen. Brug appen i stedet.",
                code="ikke_staff",
            )


class LoginView(auth_views.LoginView):
    template_name = "portal/login.html"
    authentication_form = StaffLoginForm
    redirect_authenticated_user = True


# ---------------------------------------------------------------- dashboard


@kun_staff
def dashboard(request):
    varer = Vare.objects.all()
    tal = varer.aggregate(
        varer=Count("id"),
        stk=Coalesce(Sum("antal"), 0),
        udsolgt=Count("id", filter=Q(antal__lte=0)),
        lav=Count("id", filter=Q(antal__gt=0, antal__lte=LAV_GRÆNSE)),
    )
    i_dag = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
    tal["rma_aabne"] = RMASag.objects.exclude(status=RMASag.Status.AFSLUTTET).count()
    tal["udtag_i_dag"] = Udtag.objects.filter(tidspunkt__gte=i_dag).aggregate(
        n=Coalesce(Sum("antal"), 0)
    )["n"]

    lagre = Lokation.objects.filter(aktiv=True).annotate(
        n_varer=Count("varer"),
        stk=Coalesce(Sum("varer__antal"), 0),
        udsolgt=Count("varer", filter=Q(varer__antal__lte=0)),
        lav=Count("varer", filter=Q(varer__antal__gt=0, varer__antal__lte=LAV_GRÆNSE)),
    )
    maks_stk = max([l.stk for l in lagre] + [1])
    for l in lagre:
        l.procent = round(100 * l.stk / maks_stk)

    opmærksomhed = (
        varer.filter(antal__lte=LAV_GRÆNSE)
        .select_related("lokation", "kategori")
        .order_by("antal", "navn")[:8]
    )
    return render(
        request,
        "portal/dashboard.html",
        {
            "side": "dashboard",
            "tal": tal,
            "lagre": lagre,
            "opmærksomhed": opmærksomhed,
            "seneste": seneste_udtag_qs(),
            "lav_grænse": LAV_GRÆNSE,
        },
    )


def seneste_udtag_qs(antal=8):
    return Udtag.objects.select_related("vare", "vare__lokation", "bruger")[:antal]


@kun_staff
@require_GET
def seneste_udtag(request):
    """Udsnit til dashboardet, hentes igen hvert 30. sekund."""
    return render(request, "portal/dele/seneste_udtag.html", {"seneste": seneste_udtag_qs()})


# ---------------------------------------------------------------- søgning


@kun_staff
@require_GET
def søg(request):
    q = request.GET.get("q", "").strip()
    resultater = []
    if q:
        resultater = (
            Vare.objects.filter(
                Q(navn__icontains=q)
                | Q(kode__iexact=q)
                | Q(serienr__icontains=q)
                | Q(rmanr__icontains=q)
                | Q(placering__icontains=q)
            )
            .select_related("lokation")
            .order_by("navn")[:8]
        )
    return render(request, "portal/dele/søgeresultater.html", {"q": q, "resultater": resultater})


# ---------------------------------------------------------------- varer


def filtrer_varer(request):
    g = request.GET
    qs = Vare.objects.select_related("lokation", "kategori")
    q = g.get("q", "").strip()
    if q:
        qs = qs.filter(
            Q(navn__icontains=q)
            | Q(kode__icontains=q)
            | Q(placering__icontains=q)
            | Q(serienr__icontains=q)
            | Q(rmanr__icontains=q)
            | Q(beskrivelse__icontains=q)
            | Q(kategori__navn__icontains=q)
        )
    if g.get("lager"):
        qs = qs.filter(lokation_id=g["lager"]) if g["lager"] != "ingen" else qs.filter(lokation__isnull=True)
    if g.get("kategori"):
        qs = qs.filter(kategori_id=g["kategori"]) if g["kategori"] != "ingen" else qs.filter(kategori__isnull=True)
    status = g.get("status")
    if status == "udsolgt":
        qs = qs.filter(antal__lte=0)
    elif status == "lav":
        qs = qs.filter(antal__gt=0, antal__lte=LAV_GRÆNSE)
    elif status == "paa_lager":
        qs = qs.filter(antal__gt=0)
    sortering = {
        "navn": "navn",
        "antal": "antal",
        "-antal": "-antal",
        "opdateret": "-opdateret",
    }.get(g.get("sort", "navn"), "navn")
    return qs.order_by(sortering, "navn")


@kun_staff
@require_GET
def varer(request):
    qs = filtrer_varer(request)
    side = Paginator(qs, PR_SIDE).get_page(request.GET.get("side"))
    ctx = {
        "side": "varer",
        "varer": side,
        "antal_fundet": side.paginator.count,
        "lav_grænse": LAV_GRÆNSE,
    }
    mål = request.headers.get("HX-Target")
    if er_htmx(request) and mål == "flere-varer":
        return render(request, "portal/dele/vare_raekker.html", ctx)
    if er_htmx(request) and mål == "vare-tabel":
        return render(request, "portal/dele/vare_tabel.html", ctx)
    ctx.update(
        lagre=Lokation.objects.all(),
        kategorier=Kategori.objects.all(),
        filtre=request.GET,
    )
    return render(request, "portal/varer.html", ctx)


@kun_staff
def vare_ny(request):
    form = VareForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        vare = form.save()
        return tomt_svar(besked=f"{vare.navn} er oprettet", luk=True, varerOpdateret=True)
    return render(request, "portal/dele/vare_form.html", {"form": form, "vare": None})


@kun_staff
def vare_ret(request, pk):
    vare = get_object_or_404(Vare, pk=pk)
    form = VareForm(request.POST or None, instance=vare)
    if request.method == "POST" and form.is_valid():
        form.save()
        return tomt_svar(besked=f"{vare.navn} er gemt", luk=True, varerOpdateret=True)
    return render(
        request,
        "portal/dele/vare_form.html",
        {"form": form, "vare": vare, "udtag": vare.udtag.select_related("bruger")[:6]},
    )


@kun_staff
@require_POST
def vare_slet(request, pk):
    vare = get_object_or_404(Vare, pk=pk)
    navn = vare.navn
    vare.delete()
    return tomt_svar(besked=f"{navn} er slettet", luk=True, varerOpdateret=True)


@kun_staff
@require_POST
def vare_antal(request, pk):
    """Ret antal med +/- eller et nyt tal. Returnerer kun antal-feltet."""
    vare = get_object_or_404(Vare, pk=pk)
    if "antal" in request.POST:
        try:
            nyt = max(0, int(request.POST["antal"]))
        except ValueError:
            nyt = vare.antal
        Vare.objects.filter(pk=pk).update(antal=nyt, opdateret=timezone.now())
    else:
        try:
            delta = int(request.POST.get("delta", "0"))
        except ValueError:
            delta = 0
        Vare.objects.filter(pk=pk).update(
            antal=Greatest(F("antal") + delta, 0), opdateret=timezone.now()
        )
    vare.refresh_from_db()
    return render(
        request, "portal/dele/antal.html", {"vare": vare, "lav_grænse": LAV_GRÆNSE, "blink": True}
    )


@kun_staff
@require_GET
def vare_qr(request, pk):
    vare = get_object_or_404(Vare, pk=pk)
    return HttpResponse(qr_png(vare.kode, box_size=8), content_type="image/png")


@kun_staff
@require_GET
def etiketter(request):
    """PDF med QR-etiketter til de valgte varer (?id=1&id=2) eller alle i filteret."""
    ids = request.GET.getlist("id")
    qs = Vare.objects.filter(pk__in=ids) if ids else filtrer_varer(request)
    pdf = etiketter_pdf(qs.select_related("lokation").order_by("navn"))
    svar = HttpResponse(pdf, content_type="application/pdf")
    svar["Content-Disposition"] = 'inline; filename="qr-etiketter.pdf"'
    return svar


# ---------------------------------------------------------------- lagre


def lagre_qs():
    return Lokation.objects.annotate(
        n_varer=Count("varer"),
        stk=Coalesce(Sum("varer__antal"), 0),
        udsolgt=Count("varer", filter=Q(varer__antal__lte=0)),
    ).order_by("-aktiv", "navn")


@kun_staff
@require_GET
def lagre(request):
    ctx = {"side": "lagre", "lagre": lagre_qs()}
    if er_htmx(request) and request.headers.get("HX-Target") == "lager-gitter":
        return render(request, "portal/dele/lager_gitter.html", ctx)
    return render(request, "portal/lagre.html", ctx)


@kun_staff
def lager_ny(request):
    form = LokationForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        lager = form.save()
        return tomt_svar(besked=f"Lageret {lager.navn} er oprettet", luk=True, lagreOpdateret=True)
    return render(request, "portal/dele/lager_form.html", {"form": form, "lager": None})


@kun_staff
def lager_ret(request, pk):
    lager = get_object_or_404(lagre_qs(), pk=pk)
    form = LokationForm(request.POST or None, instance=lager)
    if request.method == "POST" and form.is_valid():
        form.save()
        return tomt_svar(besked=f"{lager.navn} er gemt", luk=True, lagreOpdateret=True)
    return render(request, "portal/dele/lager_form.html", {"form": form, "lager": lager})


@kun_staff
@require_POST
def lager_slet(request, pk):
    lager = get_object_or_404(Lokation, pk=pk)
    try:
        lager.delete()
    except ProtectedError:
        return tomt_svar(besked="Lageret har varer. Flyt dem eller luk lageret i stedet.")
    return tomt_svar(besked=f"{lager.navn} er slettet", luk=True, lagreOpdateret=True)


# ---------------------------------------------------------------- kategorier


def kategorier_ctx(form=None):
    return {
        "side": "kategorier",
        "kategorier": Kategori.objects.annotate(
            n_varer=Count("varer"), stk=Coalesce(Sum("varer__antal"), 0)
        ),
        "form": form or KategoriForm(),
    }


@kun_staff
def kategorier(request):
    if request.method == "POST":
        form = KategoriForm(request.POST)
        if form.is_valid():
            k = form.save()
            svar = render(request, "portal/dele/kategori_liste.html", kategorier_ctx())
            return med_events(svar, besked=f"Kategorien {k.navn} er oprettet")
        return render(request, "portal/dele/kategori_liste.html", kategorier_ctx(form))
    if er_htmx(request):
        return render(request, "portal/dele/kategori_liste.html", kategorier_ctx())
    return render(request, "portal/kategorier.html", kategorier_ctx())


def kategori_med_tal(pk):
    return get_object_or_404(
        Kategori.objects.annotate(n_varer=Count("varer"), stk=Coalesce(Sum("varer__antal"), 0)),
        pk=pk,
    )


@kun_staff
@require_GET
def kategori_raekke(request, pk):
    return render(request, "portal/dele/kategori_raekke.html", {"k": kategori_med_tal(pk)})


@kun_staff
def kategori_ret(request, pk):
    k = kategori_med_tal(pk)
    form = KategoriForm(request.POST or None, instance=k, prefix=f"k{pk}")
    form.fields["navn"].widget.attrs["autofocus"] = True
    if request.method == "POST" and form.is_valid():
        form.save()
        return med_events(
            render(request, "portal/dele/kategori_raekke.html", {"k": k}),
            besked=f"Omdøbt til {k.navn}",
        )
    return render(request, "portal/dele/kategori_ret.html", {"k": k, "form": form})


@kun_staff
@require_POST
def kategori_slet(request, pk):
    k = get_object_or_404(Kategori, pk=pk)
    k.delete()
    return med_events(HttpResponse(""), besked=f"{k.navn} er slettet. Varerne har nu ingen kategori.")


# ---------------------------------------------------------------- udtag


def filtrer_udtag(request):
    g = request.GET
    qs = Udtag.objects.select_related("vare", "vare__lokation", "bruger")
    if g.get("q"):
        q = g["q"].strip()
        qs = qs.filter(Q(vare__navn__icontains=q) | Q(vare__kode__iexact=q))
    if g.get("lager"):
        qs = qs.filter(vare__lokation_id=g["lager"])
    if g.get("bruger"):
        qs = qs.filter(bruger_id=g["bruger"])
    dage = {"i_dag": 0, "7": 7, "30": 30}.get(g.get("periode", ""))
    if dage is not None:
        start = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        qs = qs.filter(tidspunkt__gte=start - timedelta(days=dage))
    return qs


@kun_staff
@require_GET
def udtag(request):
    qs = filtrer_udtag(request)
    side = Paginator(qs, PR_SIDE).get_page(request.GET.get("side"))
    ctx = {
        "side": "udtag",
        "udtag": side,
        "antal_fundet": side.paginator.count,
        "stk_i_alt": qs.aggregate(n=Coalesce(Sum("antal"), 0))["n"],
    }
    mål = request.headers.get("HX-Target")
    if er_htmx(request) and mål == "flere-udtag":
        return render(request, "portal/dele/udtag_raekker.html", ctx)
    if er_htmx(request) and mål == "udtag-tabel":
        return render(request, "portal/dele/udtag_tabel.html", ctx)
    ctx.update(
        lagre=Lokation.objects.all(),
        brugere=User.objects.filter(udtag__isnull=False)
        .annotate(sidst=Max("udtag__tidspunkt"))
        .order_by("username"),
        filtre=request.GET,
    )
    return render(request, "portal/udtag.html", ctx)


@kun_staff
@require_GET
def udtag_csv(request):
    svar = HttpResponse(content_type="text/csv; charset=utf-8")
    svar["Content-Disposition"] = 'attachment; filename="udtag.csv"'
    svar.write("﻿")  # så Excel læser æøå rigtigt
    w = csv.writer(svar, delimiter=";")
    w.writerow(["Tidspunkt", "Vare", "Kode", "Lager", "Antal", "Bruger"])
    for u in filtrer_udtag(request).iterator():
        w.writerow(
            [
                timezone.localtime(u.tidspunkt).strftime("%d-%m-%Y %H:%M"),
                u.vare.navn,
                u.vare.kode,
                u.vare.lokation.navn if u.vare.lokation_id else "",
                u.antal,
                u.bruger.username if u.bruger_id else "",
            ]
        )
    return svar


# ---------------------------------------------------------------- RMA-sager


def filtrer_rma(request):
    g = request.GET
    qs = RMASag.objects.select_related("lokation", "oprettet_af").prefetch_related("linjer")
    q = g.get("q", "").strip()
    if q:
        nr = q.upper().removeprefix("RMA-").removeprefix("RMA").strip()
        f = (
            Q(sted__icontains=q)
            | Q(beskrivelse__icontains=q)
            | Q(leverandoer_rmanr__icontains=q)
            | Q(linjer__produktnavn__icontains=q)
            | Q(linjer__serienr__icontains=q)
            | Q(linjer__vare__kode__iexact=q)
        )
        if nr.isdigit():
            f |= Q(pk=int(nr))
        qs = qs.filter(f).distinct()
    if g.get("status") == "aaben":
        qs = qs.exclude(status=RMASag.Status.AFSLUTTET)
    elif g.get("status") in RMASag.Status.values:
        qs = qs.filter(status=g["status"])
    if g.get("lager"):
        qs = qs.filter(lokation_id=g["lager"])
    return qs


@kun_staff
@require_GET
def rma(request):
    side = Paginator(filtrer_rma(request), PR_SIDE).get_page(request.GET.get("side"))
    ctx = {"side": "rma", "sager": side, "antal_fundet": side.paginator.count}
    mål = request.headers.get("HX-Target")
    if er_htmx(request) and mål == "flere-rma":
        return render(request, "portal/dele/rma_raekker.html", ctx)
    if er_htmx(request) and mål == "rma-tabel":
        return render(request, "portal/dele/rma_tabel.html", ctx)
    ctx.update(lagre=Lokation.objects.all(), statusser=RMASag.Status.choices, filtre=request.GET)
    return render(request, "portal/rma.html", ctx)


def rma_dialog(request, sag):
    """Fælles for ny og ret: sagen plus dens varelinjer (formset)."""
    form = RMASagForm(request.POST or None, instance=sag, prefix="sag")
    linjer = RMALinjer(request.POST or None, instance=sag, prefix="linje")
    if request.method == "POST" and form.is_valid() and linjer.is_valid():
        ny = sag.pk is None
        with transaction.atomic():
            if ny:
                form.instance.oprettet_af = request.user
            sag = form.save()
            linjer.instance = sag
            linjer.save()
        tekst = f"{sag.nummer} er oprettet" if ny else f"{sag.nummer} er gemt"
        return tomt_svar(besked=tekst, luk=True, rmaOpdateret=True)
    if request.method == "GET" and sag.pk is None and request.GET.get("vare"):
        # Startet fra en vare: udfyld første linje og lageret
        vare = Vare.objects.filter(pk=request.GET["vare"]).first()
        if vare:
            linjer = RMALinjer(
                instance=sag, prefix="linje", initial=[{"produkt": vare_tekst(vare), "antal": 1}]
            )
            form = RMASagForm(instance=sag, prefix="sag", initial={"lokation": vare.lokation_id})
    return render(
        request,
        "portal/dele/rma_form.html",
        {
            "form": form,
            "linjer": linjer,
            "sag": sag if sag.pk else None,
            "vareliste": Vare.objects.select_related("lokation").order_by("navn"),
        },
    )


@kun_staff
def rma_ny(request):
    return rma_dialog(request, RMASag())


@kun_staff
def rma_ret(request, pk):
    return rma_dialog(request, get_object_or_404(RMASag, pk=pk))


@kun_staff
@require_POST
def rma_slet(request, pk):
    sag = get_object_or_404(RMASag, pk=pk)
    nummer = sag.nummer
    sag.delete()
    return tomt_svar(besked=f"{nummer} er slettet", luk=True, rmaOpdateret=True)
