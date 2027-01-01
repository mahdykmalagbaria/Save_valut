import json

from django.conf import settings
from django.utils import timezone
from openai import OpenAI, OpenAIError

from analytics.services import monthly_activity


def available(user):
    return bool(
        settings.AI_ENABLED and settings.OPENAI_API_KEY and user.email_verified and not user.is_demo
    )


def snapshot(user, currency):
    """Construct the complete allowlist of values that may leave SaveVault."""
    today = timezone.localdate()
    month = monthly_activity(user, currency, today.replace(day=1), today)[0]
    return {
        "currency": currency,
        "language": user.profile.language,
        "income": month["income"],
        "expenses": month["expenses"],
        "net_savings": month["savings"],
    }


def explain(summary):
    instructions = (
        "Write a short plain-text overview of these month-to-date bookkeeping totals "
        "in the requested language (he is Hebrew, en is English). "
        "Compare recorded income and expenses. Net savings describes a separate change in "
        "savings balances and may include transfers. Do not assume unrecorded activity. "
        "Do not suggest investments or claim that you performed any actions. "
        "Use no links, at most three sentences."
    )
    try:
        with OpenAI(
            api_key=settings.OPENAI_API_KEY,
            base_url="https://api.openai.com/v1",
            max_retries=0,
            timeout=12,
        ) as client:
            response = client.responses.create(
                model=settings.OPENAI_MODEL,
                instructions=instructions,
                input=json.dumps(summary),
                store=False,
                max_output_tokens=350,
            )
    except OpenAIError:
        # Provider errors may contain request data. Keep them out of logs and responses.
        return None
    if response.status != "completed":
        return None
    return (response.output_text or "").strip() or None
