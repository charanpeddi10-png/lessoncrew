import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [react()], root: import.meta.dirname, css: { postcss: {} }, server: { proxy: { "/api": "http://localhost:4000", "/data": "http://localhost:4000", "/example": "http://localhost:4000" } } });
