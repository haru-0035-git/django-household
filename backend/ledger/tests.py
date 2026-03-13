from django.core.management import call_command
from django.test import Client, TestCase

from .models import Transaction


class AuthenticatedTransactionTests(TestCase):
    def setUp(self) -> None:
        call_command("bootstrap_user", username="owner", password="pass1234")
        self.client = Client()

    def test_session_is_unauthenticated_by_default(self) -> None:
        response = self.client.get("/api/session/")

        self.assertEqual(response.status_code, 200)
        self.assertJSONEqual(response.content, {"authenticated": False})

    def test_transactions_require_login(self) -> None:
        response = self.client.get("/api/transactions/")

        self.assertEqual(response.status_code, 401)
        self.assertJSONEqual(
            response.content, {"error": "authentication required"}
        )

    def test_login_enables_transaction_crud(self) -> None:
        login_response = self.client.post(
            "/api/login/",
            data='{"username": "owner", "password": "pass1234"}',
            content_type="application/json",
        )

        self.assertEqual(login_response.status_code, 200)
        self.assertJSONEqual(
            login_response.content,
            {"authenticated": True, "username": "owner"},
        )

        create_response = self.client.post(
            "/api/transactions/",
            data='{"date": "2026-03-13", "category": "Food", "amount": -1200, "memo": "Lunch"}',
            content_type="application/json",
        )

        self.assertEqual(create_response.status_code, 201)
        self.assertEqual(Transaction.objects.count(), 1)

        list_response = self.client.get("/api/transactions/")
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(len(list_response.json()), 1)

    def test_logout_invalidates_session(self) -> None:
        self.client.post(
            "/api/login/",
            data='{"username": "owner", "password": "pass1234"}',
            content_type="application/json",
        )

        logout_response = self.client.post("/api/logout/")
        self.assertEqual(logout_response.status_code, 200)

        list_response = self.client.get("/api/transactions/")
        self.assertEqual(list_response.status_code, 401)

    def test_invalid_credentials_are_rejected(self) -> None:
        response = self.client.post(
            "/api/login/",
            data='{"username": "owner", "password": "wrong"}',
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 401)
        self.assertJSONEqual(response.content, {"error": "invalid credentials"})
