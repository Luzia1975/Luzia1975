import { defineConfig } from "vite";

export default defineConfig({
  // Caminhos relativos: o .ehpk é servido localmente pelo app Even.
  base: "./",
  build: { target: "es2020" },
  server: { port: 5173 },
});
