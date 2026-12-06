import datetime
import hashlib
from functools import wraps
import bcrypt
import jwt
from django.conf import settings
from django.http import JsonResponse

from .models import AuditLog, CampusUser


def hash_password(raw_password: str) -> str:
    salt = bcrypt.gensalt(rounds=10)
    return bcrypt.hashpw(raw_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(raw_password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(raw_password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def issue_jwt(user: CampusUser) -> str:
    now = datetime.datetime.now(datetime.timezone.utc)
    payload = {
        "user_id": str(user.id),
        "email": user.official_email,
        "role": user.role,
        "institutional_id": user.institutional_id,
        "iat": now,
        "exp": now + datetime.timedelta(hours=24),
    }
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")
    if isinstance(token, bytes):
        token = token.decode("utf-8")
    return token


def decode_jwt(token: str):
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
    except Exception:
        return None


def get_current_user(request):
    auth_header = request.META.get("HTTP_AUTHORIZATION", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header.split(" ", 1)[1].strip()
    payload = decode_jwt(token)
    if not payload:
        return None
    try:
        return CampusUser.objects.get(id=payload["user_id"], is_active=True)
    except CampusUser.DoesNotExist:
        return None


def require_auth(allowed_roles=None):
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            user = get_current_user(request)
            if not user:
                return JsonResponse({"error": "Authentication required. Please log in."}, status=401)
            if allowed_roles and user.role not in allowed_roles:
                return JsonResponse(
                    {"error": f"Access denied for role '{user.role}'. Required: {', '.join(allowed_roles)}."},
                    status=403,
                )
            request.campus_user = user
            return view_func(request, *args, **kwargs)
        return wrapper
    return decorator


def log_audit(actor, action: str, target_entity: str, details: str):
    prev = AuditLog.objects.order_by("-created_at").first()
    prev_hash = prev.sha256_chain_hash if prev else "GENESIS_SDCMMS_2026"
    actor_email = actor.official_email if actor else "system@iub.edu.bd"
    raw = f"{prev_hash}|{actor_email}|{action}|{target_entity}|{details}"
    chain_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    AuditLog.objects.create(
        actor=actor,
        actor_email=actor_email,
        action=action,
        target_entity=target_entity,
        details=details,
        sha256_chain_hash=chain_hash,
    )
