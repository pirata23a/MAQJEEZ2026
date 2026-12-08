import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { db, run, get } from "./db.js";
import { hashPassword } from "./auth.js";

const __dirname = resolve(fileURLToPath(import.meta.url), "..");

const OWNER_EMAIL = "infomaqjeez@gmail.com";
const OWNER_PASS = "123456";

const stockFor = (sku) => {
  const h = [...sku].reduce((a, c) => a + c.charCodeAt(0), 0);
  return 5 + (h % 41);
};

export async function seedMaqjeez() {
  const existing = await get("SELECT id FROM users WHERE email = ?", [OWNER_EMAIL]);
  if (existing) {
    return { seeded: false, email: OWNER_EMAIL };
  }

  const companyId = (
    await run("INSERT INTO companies (name, cuit) VALUES (?, ?)", ["MAQJEEZ", "30-71924833-5"])
  ).lastInsertRowid;

  await run(
    "INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?,?,?,?,?)",
    [companyId, "MAQJEEZ", OWNER_EMAIL, hashPassword(OWNER_PASS), "owner"],
  );

  // Sin datos demo: la cuenta arranca vacía y se carga con datos reales
  // (productos propios + ventas reales + cuentas de Mercado Libre conectadas).
  return { seeded: true, count: 0, email: OWNER_EMAIL };
}

// ejecutable por CLI: npm run seed
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("seed.js")) {
  const r = await seedMaqjeez();
  if (r.seeded) console.log(`Catálogo MAQJEEZ cargado: ${r.count} productos. Entrá con ${r.email} / ${OWNER_PASS}`);
  else console.log(`La cuenta ${r.email} ya existe.`);
  process.exit(0);
}
