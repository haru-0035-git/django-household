import datetime
import json
from decimal import Decimal, InvalidOperation

from django.http import HttpResponseNotAllowed, JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .models import Transaction


def _serialize(transaction: Transaction) -> dict:
    return {
        "id": transaction.id,
        "date": transaction.date.isoformat(),
        "category": transaction.category,
        "amount": float(transaction.amount),
        "memo": transaction.memo,
        "created_at": transaction.created_at.isoformat(),
    }

def _parse_payload(payload: dict):
    date_value = payload.get("date")
    category = (payload.get("category") or "").strip()
    amount_value = payload.get("amount")
    memo = (payload.get("memo") or "").strip()

    if not date_value or not category or amount_value is None:
        return None, JsonResponse(
            {"error": "date, category, and amount are required"}, status=400
        )

    try:
        parsed_date = datetime.date.fromisoformat(date_value)
    except ValueError:
        return None, JsonResponse({"error": "date must be YYYY-MM-DD"}, status=400)

    try:
        amount = Decimal(str(amount_value))
    except (InvalidOperation, TypeError):
        return None, JsonResponse({"error": "amount must be a number"}, status=400)

    return (parsed_date, category, amount, memo), None


@csrf_exempt
def transactions(request):
    if request.method == "GET":
        items = Transaction.objects.order_by("-date", "-id")[:100]
        return JsonResponse([_serialize(item) for item in items], safe=False)

    if request.method == "POST":
        try:
            payload = json.loads(request.body or "{}")
        except json.JSONDecodeError:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        parsed, error = _parse_payload(payload)
        if error:
            return error
        parsed_date, category, amount, memo = parsed

        item = Transaction.objects.create(
            date=parsed_date,
            category=category,
            amount=amount,
            memo=memo,
        )
        return JsonResponse(_serialize(item), status=201)

    return HttpResponseNotAllowed(["GET", "POST"])


@csrf_exempt
def transaction_detail(request, transaction_id: int):
    if request.method == "DELETE":
        item = Transaction.objects.filter(pk=transaction_id).first()
        if not item:
            return JsonResponse({"error": "not found"}, status=404)
        item.delete()
        return JsonResponse({"ok": True})

    if request.method != "PUT":
        return HttpResponseNotAllowed(["PUT", "DELETE"])

    item = Transaction.objects.filter(pk=transaction_id).first()
    if not item:
        return JsonResponse({"error": "not found"}, status=404)

    try:
        payload = json.loads(request.body or "{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    parsed, error = _parse_payload(payload)
    if error:
        return error
    parsed_date, category, amount, memo = parsed

    item.date = parsed_date
    item.category = category
    item.amount = amount
    item.memo = memo
    item.save()
    return JsonResponse(_serialize(item))
