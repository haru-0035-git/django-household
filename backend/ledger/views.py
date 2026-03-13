import datetime
import json
from decimal import Decimal, InvalidOperation

from django.contrib.auth import authenticate, login, logout
from django.http import HttpRequest, HttpResponseNotAllowed, JsonResponse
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


def _parse_json(request: HttpRequest):
    try:
        return json.loads(request.body or "{}"), None
    except json.JSONDecodeError:
        return None, JsonResponse({"error": "Invalid JSON"}, status=400)


def _session_payload(request: HttpRequest) -> dict:
    if request.user.is_authenticated:
        return {"authenticated": True, "username": request.user.get_username()}
    return {"authenticated": False}


def _require_auth(request: HttpRequest):
    if request.user.is_authenticated:
        return None
    return JsonResponse({"error": "authentication required"}, status=401)


@csrf_exempt
def session_status(request: HttpRequest):
    if request.method != "GET":
        return HttpResponseNotAllowed(["GET"])
    return JsonResponse(_session_payload(request))


@csrf_exempt
def login_view(request: HttpRequest):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])

    payload, error = _parse_json(request)
    if error:
        return error

    username = (payload.get("username") or "").strip()
    password = payload.get("password") or ""
    if not username or not password:
        return JsonResponse({"error": "username and password are required"}, status=400)

    user = authenticate(request, username=username, password=password)
    if user is None:
        return JsonResponse({"error": "invalid credentials"}, status=401)

    login(request, user)
    return JsonResponse(_session_payload(request))


@csrf_exempt
def logout_view(request: HttpRequest):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    logout(request)
    return JsonResponse({"ok": True})


@csrf_exempt
def transactions(request: HttpRequest):
    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    if request.method == "GET":
        items = Transaction.objects.order_by("-date", "-id")[:100]
        return JsonResponse([_serialize(item) for item in items], safe=False)

    if request.method == "POST":
        payload, error = _parse_json(request)
        if error:
            return error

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
def transaction_detail(request: HttpRequest, transaction_id: int):
    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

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

    payload, error = _parse_json(request)
    if error:
        return error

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
