from django.contrib import admin
from django.urls import path

from ledger import views as ledger_views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/session/", ledger_views.session_status),
    path("api/login/", ledger_views.login_view),
    path("api/logout/", ledger_views.logout_view),
    path("api/transactions/", ledger_views.transactions),
    path("api/transactions/<int:transaction_id>/", ledger_views.transaction_detail),
]
