from django.urls import path
from rest_framework.authtoken.views import obtain_auth_token

from . import views

urlpatterns = [
    path("login/", obtain_auth_token, name="api-login"),
    path("mig/", views.mig, name="api-mig"),
    path("lokationer/", views.lokationer, name="lokationer"),
    path("varer/", views.alle_varer, name="alle-varer"),
    path("varer/<str:kode>/", views.vare_efter_kode, name="vare-efter-kode"),
    path("udtag/", views.udtag, name="udtag"),
    path("rma/", views.rma, name="rma"),
]
