import json
import secrets
from pathlib import PurePosixPath

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import getdate, validate_email_address
from frappe.utils.password import check_password, update_password

from daily_tracker.auth import MEMBER_FIELDS, active_member, authenticate, issue_token, token_key, tracker_actor

LOG = "Daily Status Log"
ITEM = "Daily Status Item"
ITEM_FIELDS = ["task_title", "status", "details"]
LOG_FIELDS = [
	"name", "member", "member_name", "log_date", "blockers", "next_day_plan",
	"attachment", "review_status", "employer_remarks", "reviewed_by", "reviewed_on",
]
REVIEW_STATUSES = ("Pending", "Reviewed", "Needs Clarification")


@frappe.whitelist(allow_guest=True, methods=["POST"], xss_safe=True)
@rate_limit(limit=10, seconds=60)
def login(email: str, password: str):
	user = check_password(email.strip().lower(), password, delete_tracker_cache=False)
	member = active_member(user)
	if not member:
		frappe.throw("An active tracker membership is required.", frappe.AuthenticationError)
	return {"token": issue_token(member), "member": member}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def logout():
	authenticate()
	frappe.cache().delete(token_key(frappe.get_request_header("X-Tracker-Token")))


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
def get_me():
	return authenticate()


def _save(log, actor):
	context = tracker_actor.set(actor)
	try:
		log.save(ignore_permissions=True)
	finally:
		tracker_actor.reset(context)
	return log.as_dict()


def _work_items(value):
	if isinstance(value, str):
		try:
			value = json.loads(value)
		except ValueError:
			frappe.throw("work_items must contain a JSON array.")
	if not isinstance(value, list) or not value:
		frappe.throw("At least one work item is required.")
	rows = []
	for item in value:
		if not isinstance(item, dict):
			frappe.throw("Each work item must be an object.")
		rows.append({key: item[key] for key in ITEM_FIELDS if key in item})
	return rows


@frappe.whitelist(allow_guest=True, methods=["POST"])
def submit_log(
	log_date: str,
	work_items: list[dict] | str,
	blockers: str | None = None,
	next_day_plan: str | None = None,
	attachment: str | None = None,
):
	actor = authenticate()
	day = getdate(log_date) if log_date else None
	if not day:
		frappe.throw("A log date is required.")
	rows = _work_items(work_items)
	# Serialize even first-time submissions, when there is no log row to lock yet.
	frappe.db.get_value("Tracker Member", actor.name, "name", for_update=True)
	name = frappe.db.get_value(LOG, {"member": actor.name, "log_date": day}, "name", for_update=True)
	if name:
		log = frappe.get_doc(LOG, name, for_update=True)
		if log.review_status == "Reviewed":
			frappe.throw("This log has already been reviewed.", frappe.PermissionError)
	else:
		log = frappe.new_doc(LOG)
		log.member = actor.name
		log.member_name = actor.full_name
		log.log_date = day
	log.set("work_items", rows)
	log.blockers = blockers
	log.next_day_plan = next_day_plan
	log.attachment = attachment
	return _save(log, actor)


def _logs(filters, **pagination):
	logs = frappe.get_all(LOG, filters=filters, fields=LOG_FIELDS, order_by="log_date desc, name asc", **pagination)
	by_name = {log.name: log for log in logs}
	for log in logs:
		log.work_items = []
	if logs:
		items = frappe.get_all(
			ITEM, filters={"parenttype": LOG, "parentfield": "work_items", "parent": ["in", list(by_name)]},
			fields=["parent", *ITEM_FIELDS], order_by="parent asc, idx asc",
		)
		for item in items:
			by_name[item.pop("parent")].work_items.append(item)
	return logs


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
def get_my_logs(limit: int = 20, offset: int = 0):
	actor = authenticate()
	if limit < 0 or offset < 0:
		frappe.throw("Pagination values must be non-negative.")
	return _logs({"member": actor.name}, limit_start=offset, limit_page_length=limit) if limit else []


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
def get_team_feed(
	log_date: str | None = None,
	member: str | None = None,
	review_status: str | None = None,
	has_blockers: bool | None = None,
):
	authenticate(employer=True)
	day = getdate(log_date)
	if not day:
		frappe.throw("Invalid log date.")
	filters = {"log_date": day}
	if member:
		filters["member"] = member
	if review_status:
		if review_status not in REVIEW_STATUSES:
			frappe.throw("Invalid review status.")
		filters["review_status"] = review_status
	if has_blockers is not None:
		filters["blockers"] = ["is", "set" if has_blockers else "not set"]

	submitted = set(frappe.get_all(LOG, filters={"log_date": day}, pluck="member"))
	employees = frappe.get_all(
		"Tracker Member", filters={"is_active": 1, "tracker_role": "Employee"},
		fields=MEMBER_FIELDS, order_by="full_name asc, name asc",
	)
	logs = _logs(filters)
	if logs:
		departments = dict(frappe.get_all(
			"Tracker Member", filters={"name": ["in", [log.member for log in logs]]},
			fields=["name", "department"], as_list=True,
		))
		for log in logs:
			log.department = departments.get(log.member)
	return {"logs": logs, "missing_members": [emp for emp in employees if emp.name not in submitted]}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def review_log(log_name: str, review_status: str, employer_remarks: str | None = None):
	actor = authenticate(employer=True)
	if review_status not in REVIEW_STATUSES:
		frappe.throw("Invalid review status.")
	log = frappe.get_doc(LOG, log_name, for_update=True)
	log.review_status = review_status
	log.employer_remarks = employer_remarks
	return _save(log, actor)


ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".txt"}
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024


@frappe.whitelist(allow_guest=True, methods=["POST"])
def upload_attachment():
	authenticate()
	upload = frappe.request.files.get("file")
	if upload is None or not upload.filename:
		frappe.throw("Choose a file to upload.")
	filename = PurePosixPath(upload.filename.replace("\\", "/")).name
	if PurePosixPath(filename).suffix.lower() not in ALLOWED_EXTENSIONS:
		frappe.throw("Unsupported attachment type.")
	content = upload.stream.read(MAX_ATTACHMENT_BYTES + 1)
	if not content or len(content) > MAX_ATTACHMENT_BYTES:
		frappe.throw("Attachments must be non-empty and at most 10 MB.")
	doc = frappe.get_doc({
		"doctype": "File", "file_name": f"{secrets.token_hex(6)}_{filename}",
		"is_private": 0, "content": content,
	}).insert(ignore_permissions=True)
	return {"file_url": doc.file_url, "file_name": filename}


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
def get_members():
	authenticate(employer=True)
	return frappe.get_all("Tracker Member", fields=MEMBER_FIELDS, order_by="is_active desc, full_name asc, name asc")


def _check_member_fields(full_name, role, password):
	if not full_name.strip():
		frappe.throw("Full name is required.")
	if role not in ("Employee", "Employer"):
		frappe.throw("Choose Employee or Employer.")
	if password and len(password) < 8:
		frappe.throw("Passwords must contain at least 8 characters.")


def _member_result(member):
	return {key: member.get(key) for key in MEMBER_FIELDS}


def _check_account_access(actor, user, tracker_created=False):
	# Linking a shared identity must not convey control of the underlying Frappe account.
	if tracker_created and user.user_type == "Website User":
		return
	if not frappe.has_permission("User", ptype="write", doc=user, user=actor.user):
		frappe.throw("Managing this linked account requires Frappe User write permission.", frappe.PermissionError)


@frappe.whitelist(allow_guest=True, methods=["POST"], xss_safe=True)
def add_member(email: str, full_name: str, password: str | None = None, tracker_role: str = "Employee",
               department: str | None = None, designation: str | None = None):
	actor = authenticate(employer=True)
	email = email.strip().lower()
	if not email or "," in email or validate_email_address(email) != email:
		frappe.throw("Enter one valid email address.")
	_check_member_fields(full_name, tracker_role, password)
	if frappe.db.exists("Tracker Member", {"user": email}):
		frappe.throw("This email already has a Tracker Member record.")
	existing = bool(frappe.db.exists("User", email))
	if existing:
		user = frappe.get_doc("User", email, for_update=True)
		if password:
			_check_account_access(actor, user)
	else:
		if not password:
			frappe.throw("A password is required for a new user.")
		user = frappe.get_doc({
			"doctype": "User", "email": email, "first_name": full_name.strip(),
			"enabled": 1, "send_welcome_email": 0, "user_type": "Website User",
		}).insert(ignore_permissions=True)
	if password:
		update_password(user.name, password)
	member = frappe.get_doc({
		"doctype": "Tracker Member", "user": user.name, "full_name": user.full_name,
		"tracker_role": tracker_role, "department": department, "designation": designation,
		"is_active": 1, "tracker_created_user": int(not existing),
	}).insert(ignore_permissions=True)
	frappe.db.commit()
	return {"member": _member_result(member), "existing_user_linked": existing}


@frappe.whitelist(allow_guest=True, methods=["POST"], xss_safe=True)
def update_member(member_name: str, full_name: str | None = None, tracker_role: str | None = None,
                  department: str | None = None, designation: str | None = None,
                  is_active: int | None = None, new_password: str | None = None):
	actor = authenticate(employer=True)
	# Lock in a stable order so concurrent status changes cannot remove every employer.
	employers = frappe.db.get_values(
		"Tracker Member", {"is_active": 1, "tracker_role": "Employer"}, "name",
		order_by="name asc", for_update=True, pluck=True,
	)
	if actor.name not in employers:
		frappe.throw("An active Employer membership is required.", frappe.PermissionError)
	member = frappe.get_doc("Tracker Member", member_name, for_update=True)
	role = tracker_role if tracker_role is not None else member.tracker_role
	_check_member_fields(full_name if full_name is not None else member.full_name or member.user, role, new_password)
	if is_active not in (None, 0, 1):
		frappe.throw("Invalid active status.")
	if member.name == actor.name and is_active == 0:
		frappe.throw("You cannot deactivate your own membership.")
	if member.tracker_role == "Employer" and member.is_active and len(employers) == 1 and (role != "Employer" or is_active == 0):
		frappe.throw("At least one active Employer is required.")
	if new_password or (full_name is not None and full_name.strip() != member.full_name):
		user = frappe.get_doc("User", member.user, for_update=True)
		if full_name is not None and full_name.strip() != user.full_name:
			full_name = full_name.strip()
			suffix = " ".join(filter(None, [user.middle_name, user.last_name]))
			if suffix and full_name.endswith(" " + suffix):
				user.first_name = full_name[:-(len(suffix) + 1)]
			else:
				user.first_name, user.middle_name, user.last_name = full_name, "", ""
			# A profile rename should not rerun User role/type and session management hooks.
			frappe.db.set_value("User", user.name, {
				"first_name": user.first_name, "middle_name": user.middle_name,
				"last_name": user.last_name, "full_name": full_name,
			})
			user.full_name = full_name
		member.full_name = user.full_name
		if new_password:
			_check_account_access(actor, user, member.tracker_created_user)
			update_password(user.name, new_password)
	member.tracker_role = role
	for field, value in (("department", department), ("designation", designation), ("is_active", is_active)):
		if value is not None:
			member.set(field, value)
	member.save(ignore_permissions=True)
	return _member_result(member)
