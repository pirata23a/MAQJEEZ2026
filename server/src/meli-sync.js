// Importa datos reales de una cuenta de Mercado Libre a la base:
// publicaciones -> products, órdenes -> sales (con comisión de ML).
import { get, run } from "./db.js";
import { meliApi } from "./meli.js";

const round = (n) => Math.round(Number(n) || 0);

// Importa/actualiza publicaciones de la cuenta como productos.
async function importItems(account) {
  const companyId = account.company_id;
  const uid = account.ml_user_id;
  const ids = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    // tope: 20 * 50 = 1000 publicaciones
    const r = await meliApi(account.id, `/users/${uid}/items/search?limit=50&offset=${offset}`);
    const res = r.results || [];
    ids.push(...res);
    if (res.length < 50) break;
    offset += 50;
  }

  let count = 0;
  const attrs = "id,title,price,available_quantity,thumbnail,secure_thumbnail,seller_custom_field,category_id,status";
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20);
    const r = await meliApi(account.id, `/items?ids=${batch.join(",")}&attributes=${attrs}`);
    for (const entry of r || []) {
      const it = entry.body;
      if (!it || !it.id) continue;
      const sku = it.seller_custom_field || it.id;
      const price = round(it.price);
      const stock = round(it.available_quantity);
      const image = it.secure_thumbnail || it.thumbnail || null;
      const existing = await get(
        "SELECT id FROM products WHERE company_id = ? AND ml_item_id = ?",
        [companyId, it.id],
      );
      if (existing) {
        await run(
          "UPDATE products SET name = ?, price = ?, stock = ?, sku = ?, image = COALESCE(?, image) WHERE id = ?",
          [it.title || "", price, stock, sku, image, existing.id],
        );
      } else {
        await run(
          `INSERT INTO products (company_id, sku, name, category, price, cost, stock, min_stock, alert_on,
            sold30, sold_total, since, channels, image, ml_item_id)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,date('now'),?,?,?)`,
          [companyId, sku, it.title || "", it.category_id || "", price, 0, stock, 0, 1, 0, 0,
           JSON.stringify(["ml"]), image, it.id],
        );
      }
      count++;
    }
  }
  return count;
}

// Importa órdenes recientes como ventas (con comisión de ML).
async function importOrders(account) {
  const companyId = account.company_id;
  const uid = account.ml_user_id;
  let count = 0;
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    // tope: 10 * 50 = 500 órdenes recientes
    const r = await meliApi(
      account.id,
      `/orders/search?seller=${uid}&sort=date_desc&limit=50&offset=${offset}`,
    );
    const res = r.results || [];
    for (const o of res) {
      const exists = await get(
        "SELECT id FROM sales WHERE company_id = ? AND ml_order_id = ?",
        [companyId, String(o.id)],
      );
      if (exists) continue;
      const total = round(o.total_amount);
      const fee = round((o.order_items || []).reduce((a, li) => a + (li.sale_fee || 0), 0));
      const status = o.status === "cancelled" ? "anulada" : "activa";
      const at = o.date_closed || o.date_created || null;
      const saleId = (
        await run(
          `INSERT INTO sales (company_id, code, subtotal, discount, total, payment, status, channel, ml_order_id, ml_fee, at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          [companyId, `ML-${o.id}`, total, 0, total, "mercadopago", status, "meli", String(o.id), fee, at],
        )
      ).lastInsertRowid;
      for (const li of o.order_items || []) {
        await run(
          "INSERT INTO sale_lines (sale_id, product_id, name, qty, price) VALUES (?,?,?,?,?)",
          [saleId, null, (li.item && li.item.title) || "Publicación ML", round(li.quantity) || 1, round(li.unit_price)],
        );
      }
      count++;
    }
    if (res.length < 50) break;
    offset += 50;
  }
  return count;
}

// Importa todo para una cuenta conectada.
export async function importAccount(account) {
  const items = await importItems(account);
  const orders = await importOrders(account);
  await run("UPDATE ml_accounts SET last_sync = datetime('now'), active_listings = ? WHERE id = ?", [items, account.id]);
  return { items, orders };
}
