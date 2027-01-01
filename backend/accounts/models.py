from uuid import uuid4

from django.contrib.auth.base_user import BaseUserManager
from django.contrib.auth.models import AbstractUser
from django.db import models, transaction
from django.db.models.functions import Lower
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone

from config.money import CURRENCIES


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **fields):
        if not email:
            raise ValueError("An email address is required.")
        user = self.model(email=email.strip().lower(), **fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **fields):
        fields.setdefault("is_staff", True)
        fields.setdefault("is_superuser", True)
        fields.setdefault("email_verified", True)
        if not (fields["is_staff"] and fields["is_superuser"]):
            raise ValueError("Superusers must have both staff and superuser status.")
        return self.create_user(email, password, **fields)


class User(AbstractUser):
    username = None
    email = models.EmailField(unique=True)
    email_verified = models.BooleanField(default=False)
    google_subject = models.CharField(max_length=255, unique=True, null=True, blank=True)
    is_demo = models.BooleanField(default=False)
    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("email"), name="identity_email_case_insensitive"),
        ]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        fields = kwargs.get("update_fields")
        if self.pk is None or (fields is not None and "password" not in fields):
            return super().save(*args, **kwargs)

        # Django's internal password form and API resets must both revoke app sessions.
        with transaction.atomic():
            previous = (
                User.objects.select_for_update()
                .filter(pk=self.pk)
                .values_list("password", flat=True)
                .first()
            )
            super().save(*args, **kwargs)
            if previous is not None and previous != self.password:
                self.login_sessions.filter(revoked_at__isnull=True).update(
                    revoked_at=timezone.now()
                )


class UserProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    currency = models.CharField(
        max_length=3, choices=[(code, code) for code in CURRENCIES], default="ILS"
    )
    monthly_income = models.DecimalField(decimal_places=2, max_digits=18, default="0.00")
    language = models.CharField(
        max_length=2, default="en", choices=[("en", "English"), ("he", "עברית")]
    )
    theme = models.CharField(
        max_length=6,
        default="system",
        choices=[("system", "System"), ("light", "Light"), ("dark", "Dark")],
    )
    in_app_notifications = models.BooleanField(default=True)
    email_notifications = models.BooleanField(default=False)
    totp_key = models.BinaryField(blank=True, default=bytes)
    totp_enabled = models.BooleanField(default=False)
    last_totp_step = models.BigIntegerField(default=0)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(monthly_income__gte=0), name="income_setting_nonnegative"
            ),
            models.CheckConstraint(
                condition=models.Q(currency__in=CURRENCIES), name="valid_profile_currency"
            ),
        ]


@receiver(post_save, sender=User)
def ensure_profile(sender, instance, created, raw, **kwargs):
    if created and not raw:
        UserProfile.objects.create(user=instance)


class LoginSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="login_sessions")
    refresh_jti = models.CharField(max_length=64, unique=True)
    device = models.CharField(max_length=160)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    revoked_at = models.DateTimeField(null=True)

    def revoke(self):
        self.revoked_at = timezone.now()
        self.save(update_fields=["revoked_at"])
