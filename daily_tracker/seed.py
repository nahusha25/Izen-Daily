import frappe
from frappe.utils import add_days, today


def seed_demo_data():
	"""Create missing demo records. Re-running preserves existing passwords and logs."""
	members = {}
	for email, first_name, role in (
		("employer@tracker.local", "Demo Employer", "Employer"),
		("emp1@tracker.local", "Demo Employee One", "Employee"),
		("emp2@tracker.local", "Demo Employee Two", "Employee"),
	):
		new_user = not frappe.db.exists("User", email)
		if new_user:
			frappe.get_doc({
				"doctype": "User",
				"email": email,
				"first_name": first_name,
				"user_type": "Website User",
				"enabled": 1,
				"send_welcome_email": 0,
				"new_password": "Password@123",
			}).insert(ignore_permissions=True)
		member = frappe.db.get_value("Tracker Member", {"user": email}, "name")
		if not member:
			member = frappe.get_doc({
				"doctype": "Tracker Member",
				"user": email,
				"full_name": frappe.db.get_value("User", email, "full_name"),
				"tracker_role": role,
				"is_active": 1,
				"tracker_created_user": int(new_user),
			}).insert(ignore_permissions=True).name
		members[email] = member

	day = today()
	for email, log_date, title, status, blockers in (
		("emp1@tracker.local", day, "Validate release checklist", "Completed", None),
		("emp2@tracker.local", add_days(day, -1), "Confirm deployment window", "Blocked",
		 "Awaiting client approval."),
	):
		member = members[email]
		if not frappe.db.exists("Daily Status Log", {"member": member, "log_date": log_date}):
			frappe.get_doc({
				"doctype": "Daily Status Log",
				"member": member,
				"member_name": frappe.db.get_value("Tracker Member", member, "full_name"),
				"log_date": log_date,
				"review_status": "Pending",
				"work_items": [{"task_title": title, "status": status}],
				"blockers": blockers,
			}).insert(ignore_permissions=True)
	return members
