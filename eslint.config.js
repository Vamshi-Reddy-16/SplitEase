module.exports = [
  {
    ignores: [
      "node_modules/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "backups/**",
      "**/dist/**",
      "apps/web/postcss.config.js",
      "apps/web/tailwind.config.js",
      "public/css/style 2.css",
      "public/js/app 2.js",
    ],
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        console: "readonly",
        process: "readonly",
        require: "readonly",
        module: "readonly",
        __dirname: "readonly",
        document: "readonly",
        window: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-var": "error",
      semi: ["error", "always"],
      quotes: ["error", "double", { avoidEscape: true }],
    },
  },
];
