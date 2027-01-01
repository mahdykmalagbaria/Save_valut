import os
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent
DEBUG = os.getenv("DJANGO_DEBUG", "1") == "1"
DEMO_ENABLED = DEBUG and os.getenv("DEMO_ENABLED", "1") == "1"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "development-only-insecure-change-before-deployment")
if not DEBUG and (len(SECRET_KEY)<50 or "development-only" in SECRET_KEY):
    raise ImproperlyConfigured("Set a strong DJANGO_SECRET_KEY of at least 50 characters")
ALLOWED_HOSTS = [
    host.strip() for host in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]").split(",")
    if host.strip()
]
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
if not DEBUG:
    origin = urlsplit(FRONTEND_URL)
    if (
        origin.scheme != "https" or not origin.hostname or origin.username is not None
        or origin.path or origin.query or origin.fragment
        or origin.hostname not in ALLOWED_HOSTS or "*" in ALLOWED_HOSTS
    ):
        raise ImproperlyConfigured("Set an HTTPS FRONTEND_URL and its exact ALLOWED_HOSTS entry.")
CSRF_TRUSTED_ORIGINS = [FRONTEND_URL]
if DEBUG:
    CSRF_TRUSTED_ORIGINS += ["http://127.0.0.1:5173","http://localhost:5173"]
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
SECURE_SSL_REDIRECT = not DEBUG
SECURE_HSTS_SECONDS = 0 if DEBUG else 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = not DEBUG and os.getenv("HSTS_INCLUDE_SUBDOMAINS") == "1"
SECURE_HSTS_PRELOAD = SECURE_HSTS_INCLUDE_SUBDOMAINS and os.getenv("HSTS_PRELOAD") == "1"
if os.getenv("TRUST_PROXY")=="1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO","https")
SECURE_REFERRER_POLICY = "same-origin"
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID","")
AI_ENABLED = os.getenv("AI_ENABLED", "0") == "1"
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY","")
OPENAI_MODEL = os.getenv("OPENAI_MODEL","gpt-4.1-mini")

APPS = ["accounts","wallets","ledger","savings","budgets","expenses","income","recurring","challenges","analytics","notifications","reports","ai_assistant","administration"]
INSTALLED_APPS = [
    "django.contrib.admin","django.contrib.auth","django.contrib.contenttypes",
    "django.contrib.sessions","django.contrib.messages","django.contrib.staticfiles",
    "rest_framework","drf_spectacular", *APPS,
]
MIDDLEWARE = [
    "config.privacy.private_responses",
    "django.middleware.security.SecurityMiddleware","whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware","django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware","django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware","django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
TEMPLATES = [{"BACKEND":"django.template.backends.django.DjangoTemplates","DIRS":[],"APP_DIRS":True,
"OPTIONS":{"context_processors":["django.template.context_processors.request","django.contrib.auth.context_processors.auth","django.contrib.messages.context_processors.messages"]}}]
WSGI_APPLICATION = "config.wsgi.application"
DATABASES = {"default":{"ENGINE":"django.db.backends.postgresql","NAME":os.getenv("PGDATABASE","savevault"),
    "USER":os.getenv("PGUSER","savevault"),"PASSWORD":os.getenv("PGPASSWORD",""),
    "HOST":os.getenv("PGHOST","127.0.0.1"),"PORT":os.getenv("PGPORT","5432")}}
AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [{"NAME":"django.contrib.auth.password_validation."+name} for name in
    ["UserAttributeSimilarityValidator","MinimumLengthValidator","CommonPasswordValidator","NumericPasswordValidator"]]
PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher","django.contrib.auth.hashers.PBKDF2PasswordHasher"]
LANGUAGE_CODE = "en-us"
TIME_ZONE = os.getenv("TIME_ZONE","Asia/Jerusalem")
USE_TZ = True
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_ROOT = BASE_DIR / "media"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
DATA_UPLOAD_MAX_MEMORY_SIZE = FILE_UPLOAD_MAX_MEMORY_SIZE = 5242880
REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PERMISSION_CLASSES":["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_AUTHENTICATION_CLASSES":["accounts.authentication.SessionAuthentication"],
    "DEFAULT_SCHEMA_CLASS":"drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES":["rest_framework.throttling.AnonRateThrottle","rest_framework.throttling.UserRateThrottle"],
    "DEFAULT_THROTTLE_RATES":{"anon":"100/hour","user":"600/min","auth":"20/min","assistant":"10/min"},
}
SIMPLE_JWT = {"ACCESS_TOKEN_LIFETIME":timedelta(minutes=10),"REFRESH_TOKEN_LIFETIME":timedelta(days=14),
"ROTATE_REFRESH_TOKENS":True,"BLACKLIST_AFTER_ROTATION":False}
SPECTACULAR_SETTINGS = {"TITLE":"SaveVault API","VERSION":"1.0","SERVE_INCLUDE_SCHEMA":False,
    "ENUM_NAME_OVERRIDES":{"CurrencyEnum":"config.money.CURRENCIES"},
    "COMPONENT_SPLIT_REQUEST":True}
EMAIL_BACKEND = os.getenv("EMAIL_BACKEND","django.core.mail.backends.locmem.EmailBackend" if DEBUG else "django.core.mail.backends.smtp.EmailBackend")
EMAIL_HOST = os.getenv("EMAIL_HOST","localhost")
EMAIL_PORT = int(os.getenv("EMAIL_PORT","587"))
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER","")
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD","")
EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS","1")=="1"
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL","noreply@savevault.local")
EMAIL_TIMEOUT = 10
CELERY_BROKER_URL = os.getenv("REDIS_URL","redis://localhost:6379/0")
CELERY_BEAT_SCHEDULE = {
"post-due-rules":{"task":"recurring.tasks.process_due_rules","schedule":300.0},
}
CELERY_TIMEZONE = TIME_ZONE
if os.getenv("REDIS_URL"):
    CACHES={"default":{"BACKEND":"django.core.cache.backends.redis.RedisCache","LOCATION":CELERY_BROKER_URL,"KEY_PREFIX":"sv"}}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"private_request": {"()": "config.privacy.RequestLogFilter"}},
    "handlers": {
        "request_status": {
            "class": "logging.StreamHandler",
            "filters": ["private_request"],
            "level": "WARNING",
        }
    },
    "loggers": {
        name: {"handlers": ["request_status"], "level": "WARNING", "propagate": False}
        for name in ("django.request", "django.server", "django.security")
    },
}
