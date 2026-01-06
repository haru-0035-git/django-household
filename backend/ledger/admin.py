from django.contrib import admin

from .models import Transaction


@admin.register(Transaction)
class TransactionAdmin(admin.ModelAdmin):
    list_display = ("date", "category", "amount", "memo", "created_at")
    list_filter = ("category", "date")
    search_fields = ("category", "memo")
