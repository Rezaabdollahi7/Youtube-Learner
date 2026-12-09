import next from "eslint-config-next";

const config = [
  { ignores: [".next/**", "node_modules/**", ".claude/**", "next-env.d.ts"] },
  ...next,
  {
    rules: {
      // RTL: physical spacing/positioning utilities are banned; use logical ones (ps/pe/ms/me/start/end).
      "no-restricted-syntax": [
        "warn",
        {
          selector: "Literal[value=/(^|\\s)(pl|pr|ml|mr|left|right)-[0-9]/]",
          message: "Use logical Tailwind utilities (ps-/pe-/ms-/me-/start-/end-) for RTL.",
        },
      ],
    },
  },
];

export default config;
