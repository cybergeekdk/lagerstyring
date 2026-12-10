from django.contrib.auth import views as auth_views
from django.urls import path

from . import views

app_name = "portal"

urlpatterns = [
    path("", views.dashboard, name="dashboard"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("logud/", auth_views.LogoutView.as_view(next_page="portal:login"), name="logud"),
    path("soeg/", views.søg, name="soeg"),
    path("seneste-udtag/", views.seneste_udtag, name="seneste_udtag"),
    path("varer/", views.varer, name="varer"),
    path("varer/ny/", views.vare_ny, name="vare_ny"),
    path("varer/etiketter/", views.etiketter, name="etiketter"),
    path("varer/<int:pk>/", views.vare_ret, name="vare_ret"),
    path("varer/<int:pk>/slet/", views.vare_slet, name="vare_slet"),
    path("varer/<int:pk>/antal/", views.vare_antal, name="vare_antal"),
    path("varer/<int:pk>/qr.png", views.vare_qr, name="vare_qr"),
    path("lagre/", views.lagre, name="lagre"),
    path("lagre/ny/", views.lager_ny, name="lager_ny"),
    path("lagre/<int:pk>/", views.lager_ret, name="lager_ret"),
    path("lagre/<int:pk>/slet/", views.lager_slet, name="lager_slet"),
    path("kategorier/", views.kategorier, name="kategorier"),
    path("kategorier/<int:pk>/", views.kategori_raekke, name="kategori_raekke"),
    path("kategorier/<int:pk>/ret/", views.kategori_ret, name="kategori_ret"),
    path("kategorier/<int:pk>/slet/", views.kategori_slet, name="kategori_slet"),
    path("udtag/", views.udtag, name="udtag"),
    path("udtag/csv/", views.udtag_csv, name="udtag_csv"),
    path("rma/", views.rma, name="rma"),
    path("rma/ny/", views.rma_ny, name="rma_ny"),
    path("rma/<int:pk>/", views.rma_ret, name="rma_ret"),
    path("rma/<int:pk>/slet/", views.rma_slet, name="rma_slet"),
]
