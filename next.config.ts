import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  serverExternalPackages: ["sharp", "tesseract.js"],
  // Leitura de print (OCR): o worker do Tesseract, o motor wasm e o idioma português são lidos do disco em tempo de execução
  outputFileTracingIncludes: {
    "/**/*": [
      "./node_modules/tesseract.js/src/**/*",
      "./node_modules/tesseract.js-core/tesseract-core*.js",
      "./node_modules/tesseract.js-core/tesseract-core*.wasm",
      "./node_modules/@tesseract.js-data/por/4.0.0_best_int/**/*",
    ],
  },
};

export default nextConfig;
