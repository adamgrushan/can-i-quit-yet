// Copies the single-file build to the repo root so it can be committed and
// downloaded straight from GitHub ("Download raw file").
import { copyFileSync } from "node:fs";

copyFileSync("dist/index.html", "Can-I-Quit-Yet.html");
console.log("Wrote Can-I-Quit-Yet.html");
