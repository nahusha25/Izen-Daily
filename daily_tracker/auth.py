import hashlib
import secrets
from contextvars import ContextVar

import frappe

MEMBER_FIELDS = ["name", "user", "full_name", "tracker_role", "department", "designation", "is_active"]
TOKEN_TTL = 7 * 24 * 60 * 60
# Set only around tracker writes. Desk writes use the normal session identity.
tracker_actor = ContextVar("daily_tracker_actor", default=None)


def active_member(user):
	if not user or not frappe.db.get_value("User", user, "enabled"):
		return None
	# Read membership from the database on every request, including uploads and admin actions.
	return frappe.db.get_value(
		"Tracker Member", {"user": user, "is_active": 1}, MEMBER_FIELDS, as_dict=True, cache=False
	)


def token_key(token):
	digest = hashlib.sha256(token.encode()).hexdigest()
	return frappe.cache().make_key(f"daily_tracker:token:{digest}")


def issue_token(member):
	token = secrets.token_urlsafe(32)
	frappe.cache().set(token_key(token), member.user, ex=TOKEN_TTL)
	return token


def authenticate(*, employer=False):
	token = frappe.get_request_header("X-Tracker-Token")
	user = frappe.cache().get(token_key(token)) if token else None
	member = active_member(user.decode() if isinstance(user, bytes) else user)
	if not member:
		frappe.throw("A valid tracker token is required.", frappe.AuthenticationError)
	if employer and member.tracker_role != "Employer":
		frappe.throw("An Employer membership is required.", frappe.PermissionError)
	return member
