#!/usr/bin/env node
const readline = require("readline");
const path = require("path");
const { execSync } = require("child_process");

require("./env.cjs");

if (process.env.NODE_ENV === "production") {
  console.error("REFUSED: db:reset cannot run when NODE_ENV=production.");
  process.exit(1);
}

const rootDir = path.resolve(__dirname, "..");
const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

function runReset() {
  console.log("Dropping schema, re-applying migrations, and seeding fresh database...");
  execSync(`${npxCmd} prisma migrate reset --force --skip-seed`, { stdio: "inherit", cwd: rootDir });
  execSync(`${npmCmd} run db:setup`, { stdio: "inherit", cwd: rootDir });
  console.log("Database reset and setup completed.");
}

const confirmedFlag = process.argv.includes("--yes") || (process.env.CONFIRM_DB_RESET || "").toUpperCase() === "YES";
if (confirmedFlag) {
  runReset();
  process.exit(0);
}

if (!process.stdin.isTTY) {
  console.error("db:reset requires confirmation. Pass --yes or set CONFIRM_DB_RESET=YES.");
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question("This will DROP and re-create all database data. Type RESET to continue: ", (answer) => {
  rl.close();
  if (answer.trim() !== "RESET") {
    console.log("Cancelled.");
    process.exit(1);
  }
  runReset();
});
