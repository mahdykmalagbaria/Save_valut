"""Run from backend/ behind a local, trusted TLS proxy."""
import os

if os.getenv("DJANGO_DEBUG") != "0":
    raise RuntimeError("The production server requires DJANGO_DEBUG=0")

bind = "127.0.0.1:8000"
workers = int(os.getenv("WEB_CONCURRENCY", "2"))
timeout = 60
accesslog = None
errorlog = "-"
forwarded_allow_ips = "127.0.0.1"
