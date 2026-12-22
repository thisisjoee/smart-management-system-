import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [tailwindcss()],
  // This client-only app has no React Server Components boundary.
  build: {
    rolldownOptions: {
      onwarn(warning, defaultHandler) {
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          warning.message.includes("lucide-react") &&
          warning.message.includes("use client")
        )
          return;
        defaultHandler(warning);
      },
    },
  },
});
