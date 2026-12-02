export const TOKEN = "daily_tracker.token";
const writes = new Set([
	"login",
	"logout",
	"submit_log",
	"review_log",
	"upload_attachment",
	"add_member",
	"update_member",
]);

export async function request(endpoint, data = {}, signal) {
	const token = localStorage.getItem(TOKEN) || "";
	const url = new URL("/api/method/daily_tracker.api." + endpoint, window.location.origin);
	const post = writes.has(endpoint);
	const multipart = data instanceof FormData;
	if (!post) url.search = new URLSearchParams(data).toString();
	const response = await fetch(url, {
		method: post ? "POST" : "GET",
		credentials: "omit",
		cache: "no-store",
		headers: {
			"X-Tracker-Token": token,
			Accept: "application/json",
			...(post && !multipart && { "Content-Type": "application/json" }),
		},
		body: multipart ? data : post ? JSON.stringify(data) : undefined,
		signal,
	});
	const result = await response.json().catch(() => ({}));
	if (response.status === 401 || result.exc_type === "AuthenticationError") {
		if ((localStorage.getItem(TOKEN) || "") === token) {
			localStorage.removeItem(TOKEN);
			if (window.location.pathname !== "/daily-tracker/login")
				window.location.replace("/daily-tracker/login");
		}
		throw new Error(
			endpoint === "login"
				? "Sign-in failed. Check your credentials and tracker membership."
				: "Your session has expired.",
		);
	}
	if (!response.ok || result.exc_type) {
		let message;
		try {
			const messages = JSON.parse(result._server_messages);
			message = JSON.parse(messages[0]).message;
		} catch {
			/* Some Frappe errors have no user-facing message. */
		}
		const error = new Error(
			message ||
				(response.status === 429
					? "Too many requests. Try again shortly."
					: "The request failed. Please try again."),
		);
		error.status = response.status;
		throw error;
	}
	return result.message;
}

export function getLocalToday(date = new Date()) {
	return [
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, "0"),
		String(date.getDate()).padStart(2, "0"),
	].join("-");
}

export function formatDay(value) {
	return new Intl.DateTimeFormat(undefined, {
		weekday: "short",
		month: "short",
		day: "numeric",
		year: "numeric",
	}).format(new Date(value + "T12:00:00"));
}

export const reviewStatuses = ["Pending", "Reviewed", "Needs Clarification"];
export const taskStatuses = ["Completed", "In Progress", "Blocked"];
