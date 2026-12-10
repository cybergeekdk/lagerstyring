from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView

urlpatterns = [
    path("", RedirectView.as_view(url="/portal/", permanent=False)),
    path("portal/", include("portal.urls")),
    path("admin/", admin.site.urls),
    path("api/", include("lager.urls")),
]
