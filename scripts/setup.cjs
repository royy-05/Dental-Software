#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execSync, spawnSync } = require("child_process");

const rootDir = path.resolve(__dirname, "..");
const envPath = path.join(rootDir, ".env");
const envExamplePath = path.join(rootDir, ".env.example");

console.log("\n=======================================================");
console.log("Kivi Health Booking Platform - Setup");
console.log("=======================================================\n");

if (fs.existsSync(envPath)) {
  console.log("Existing .env file found (preserving existing configuration).");
} else {
  if (!fs.existsSync(envExamplePath)) {
    console.error("Error: .env.example not found.");
    process.exit(1);
  }

  console.log("Creating .env from .env.example with random cryptographic secrets...");
  let envContent = fs.readFileSync(envExamplePath, "utf8");
  const randBase64 = () => crypto.randomBytes(32).toString("base64");
  const adminPw = `Kivi!${crypto.randomBytes(12).toString("base64url")}`;

  envContent = envContent.replace(/^AUTH_SECRET=".*"|^AUTH_SECRET=/m, `AUTH_SECRET="${randBase64()}"`);
  envContent = envContent.replace(/^APP_ENCRYPTION_KEY=".*"|^APP_ENCRYPTION_KEY=/m, `APP_ENCRYPTION_KEY="${randBase64()}"`);
  envContent = envContent.replace(/^LINK_SIGNING_SECRET=".*"|^LINK_SIGNING_SECRET=/m, `LINK_SIGNING_SECRET="${randBase64()}"`);
  envContent = envContent.replace(/^SUPER_ADMIN_PASSWORD=".*"|^SUPER_ADMIN_PASSWORD=/m, `SUPER_ADMIN_PASSWORD="${adminPw}"`);

  fs.writeFileSync(envPath, envContent, "utf8");
  console.log("Generated .env. Review SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in .env.");
}

console.log("\nStarting Docker PostgreSQL container...");
try {
  execSync("docker compose up -d", { stdio: "inherit", cwd: rootDir });
} catch {
  console.error("\nFailed to start Docker container. Ensure Docker Desktop is running.");
  process.exit(1);
}

const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

console.log("\nWaiting for PostgreSQL to accept connections...");
for (let i = 0; i < 30; i++) {
  try {
    const res = spawnSync("docker", ["compose", "exec", "-T", "db", "pg_isready", "-U", "kivi", "-d", "kivi"], {
      cwd: rootDir,
      encoding: "utf8",
    });
    if (res.status === 0) break;
  } catch {}
  execSync(process.platform === "win32" ? "ping 127.0.0.1 -n 2 > nul" : "sleep 1", { shell: true });
}

console.log("\nGenerating Prisma client...");
execSync(`${npxCmd} prisma generate`, { stdio: "inherit", cwd: rootDir });

console.log("\nRunning migrations, job queue setup, and initial Super Admin seed...");
execSync(`${npmCmd} run db:setup`, { stdio: "inherit", cwd: rootDir });

console.log("\n=======================================================");
console.log("Setup complete.");
console.log("Next steps:");
console.log("  1. Start the web server:  npm run dev");
console.log("  2. Start the job worker:  npm run worker");
console.log("  3. Sign in to Admin at:   http://localhost:3000/admin/login");
console.log("=======================================================\n");
