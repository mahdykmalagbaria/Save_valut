import logging

from django.utils.cache import patch_cache_control


def private_responses(get_response):
    """Apply to downloads, failed requests and redirects as well as JSON responses."""

    def middleware(request):
        response = get_response(request)
        if request.path_info.startswith(("/api/", "/internal/")):
            patch_cache_control(response, private=True, no_store=True)
            response["Referrer-Policy"] = "no-referrer"
        return response

    return middleware


class RequestLogFilter(logging.Filter):
    """Keep the status and method without query strings, URL identifiers or request data."""

    def filter(self, record):
        request = getattr(record, "request", None)
        method = getattr(request, "method", None)
        if record.name == "django.server" and record.args:
            # runserver supplies the raw request line with a socket, not an HttpRequest.
            method = str(record.args[0]).partition(" ")[0]
        method = (
            method
            if method in {"GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT", "DELETE"}
            else "HTTP"
        )
        status = getattr(record, "status_code", "-")
        record.msg, record.args = "%s %s", (method, status)
        record.exc_info = record.exc_text = record.stack_info = None
        return True
