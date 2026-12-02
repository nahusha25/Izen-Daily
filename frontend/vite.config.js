import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
	plugins: [react()],
	base: "/assets/daily_tracker/frontend/",
	build: { outDir: "../daily_tracker/public/frontend", emptyOutDir: true },
});
