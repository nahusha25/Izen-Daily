import { useEffect, useState } from "react";
import { getLocalToday } from "./api.js";

export function useLocalToday() {
	const [day, setDay] = useState(getLocalToday);

	useEffect(() => {
		let midnightTimer;
		function syncDay() {
			const now = new Date();
			setDay(getLocalToday(now));

			// Recalculate local midnight after sleep, a clock change, or a DST transition.
			const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
			clearTimeout(midnightTimer);
			midnightTimer = setTimeout(syncDay, midnight - now);
		}
		function onVisibilityChange() {
			if (document.visibilityState === "visible") syncDay();
		}

		syncDay();
		const fallback = setInterval(syncDay, 60_000);
		document.addEventListener("visibilitychange", onVisibilityChange);
		window.addEventListener("focus", syncDay);
		return () => {
			clearTimeout(midnightTimer);
			clearInterval(fallback);
			document.removeEventListener("visibilitychange", onVisibilityChange);
			window.removeEventListener("focus", syncDay);
		};
	}, []);

	return day;
}
