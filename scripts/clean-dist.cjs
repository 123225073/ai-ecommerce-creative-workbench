const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const packageRoot = process.cwd();
const target = path.resolve(packageRoot, "dist");

if (path.basename(target) !== "dist") {
  throw new Error(`Refusing to remove non-dist path: ${target}`);
}

if (path.dirname(target) !== packageRoot) {
  throw new Error(`Refusing to remove dist outside package root: ${target}`);
}

if (process.platform === "win32") {
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      [
        "$target = $env:CLEAN_DIST_TARGET;",
        "if ((Split-Path -Leaf $target) -ne 'dist') { throw \"Refusing to remove non-dist path: $target\" }",
        "if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }",
      ].join("; "),
    ],
    {
      env: {
        ...process.env,
        CLEAN_DIST_TARGET: target,
      },
      stdio: "inherit",
    },
  );
} else {
  fs.rmSync(target, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 100,
  });
}
