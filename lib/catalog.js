'use strict';

// Fixed field names mirror the products table. Only values come from the form.
const lengths = {
  product_name: 160, flooring_type: 70, manufacturer: 110, material: 110,
  color: 80, pricing_unit: 30, product_dimensions: 100, description: 5000
};
const columns = [...Object.keys(lengths), 'unit_price', 'coverage_sqft_per_box'];

function productValues(body) {
  const fields = {};
  for (const [key, limit] of Object.entries(lengths)) {
    const value = body[key] ?? '';
    if (typeof value !== 'string' || value.trim().length > limit) return null;
    if (!value.trim() && !['product_dimensions', 'description'].includes(key)) return null;
    fields[key] = value.trim() || null;
  }
  const price = body.unit_price;
  const coverage = body.coverage_sqft_per_box ?? '';
  if (typeof price !== 'string' || !/^\d{1,8}(\.\d{1,4})?$/.test(price)) return null;
  if (typeof coverage !== 'string' ||
      (coverage && (!/^\d{1,9}(\.\d{1,3})?$/.test(coverage) || Number(coverage) <= 0))) return null;
  return [...Object.values(fields), price, coverage || null];
}

module.exports = function installCatalog(app, pool, auth) {
  const staff = auth.requireRole('anna');
  app.get('/api/products', auth.requireLogin, async (req, res) => {
    const [products] = await pool.query(
      `SELECT product_id, ${columns.join(', ')} FROM products ORDER BY product_name, product_id`);
    res.json(products);
  });

  async function save(req, res) {
    const id = req.params.productId;
    const values = productValues(req.body || {});
    if (!values || (id && !/^[1-9]\d{0,9}$/.test(id))) {
      return res.status(400).json({ error: 'Check product details, unit price and coverage.' });
    }
    // Quotes and orders retain the price agreed when the quote was written.
    if (id) {
      const [result] = await pool.execute(
        `UPDATE products SET ${columns.map(key => key + ' = ?').join(', ')} WHERE product_id = ?`,
        [...values, id]);
      if (!result.affectedRows) return res.status(404).json({ error: 'Product not found.' });
      return res.json({ product_id: Number(id) });
    }
    const [result] = await pool.execute(
      `INSERT INTO products (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values);
    res.status(201).json({ product_id: result.insertId });
  }

  app.post('/api/anna/products', staff, save);
  app.post('/api/anna/products/:productId', staff, save);
};
