import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Create or update the single login user from args or environment."

    def add_arguments(self, parser):
        parser.add_argument("--username", dest="username")
        parser.add_argument("--password", dest="password")

    def handle(self, *args, **options):
        username = options["username"] or os.getenv("HOUSEHOLD_USERNAME", "").strip()
        password = options["password"] or os.getenv("HOUSEHOLD_PASSWORD", "")

        if not username or not password:
            self.stdout.write(
                self.style.WARNING(
                    "Skipped bootstrap_user because HOUSEHOLD_USERNAME or "
                    "HOUSEHOLD_PASSWORD is not set."
                )
            )
            return

        user_model = get_user_model()
        user, created = user_model.objects.get_or_create(username=username)
        user.set_password(password)
        user.is_active = True
        user.save()

        action = "Created" if created else "Updated"
        self.stdout.write(self.style.SUCCESS(f"{action} login user '{username}'"))
