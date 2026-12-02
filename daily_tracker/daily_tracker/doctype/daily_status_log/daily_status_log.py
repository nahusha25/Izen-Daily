import frappe
from frappe.model.document import Document
from frappe.utils import now_datetime

from daily_tracker.auth import active_member, tracker_actor


class DailyStatusLog(Document):
	def validate(self):
		duplicate = frappe.db.get_value(
			"Daily Status Log", {"member": self.member, "log_date": self.log_date}, "name"
		)
		if duplicate and (self.is_new() or duplicate != self.name):
			frappe.throw("This member already has a log for that date.", frappe.DuplicateEntryError)

		self.validate_review()

	def validate_review(self):
		before = self.get_doc_before_save()
		old_status = before.review_status if before else "Pending"
		actor = tracker_actor.get() or active_member(frappe.session.user)
		employer = actor and actor.tracker_role == "Employer"

		if before and old_status == "Reviewed" and not employer:
			frappe.throw("Only an Employer can edit a reviewed log.", frappe.PermissionError)

		status_changed = self.review_status != old_status
		old_remarks = before.employer_remarks if before else None
		if (status_changed or (self.employer_remarks or "") != (old_remarks or "")) and not employer:
			frappe.throw("Only an Employer can review a log.", frappe.PermissionError)

		if status_changed:
			self.reviewed_by = actor.user
			self.reviewed_on = now_datetime()
		else:
			self.reviewed_by = before.reviewed_by if before else None
			self.reviewed_on = before.reviewed_on if before else None

		if old_status == "Needs Clarification" and actor and actor.tracker_role == "Employee" and actor.name == self.member:
			self.review_status = "Pending"


def on_doctype_update():
	frappe.db.add_unique("Daily Status Log", ["member", "log_date"])
