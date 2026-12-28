import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';
import { verifyToken, verifySeller } from '../../middleware/auth.js';

const router = Router();
router.use(verifyToken, verifySeller);
const products = db.collection('products');

router.get('/:section', async (req, res) => {
  const { section } = req.params;
  const sellerId = req.user.id;
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const pageSize = 8;
  const paging = [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }];
  let source = products;
  let pipeline = [{ $match: { sellerId } }, { $sort: { createdAt: -1 } }, { $project: { storageKey: 0 } }];

  if (section === 'sales' || section === 'earnings') {
    source = db.collection('orders');
    pipeline = [
      { $match: { status: 'paid' } }, { $unwind: '$items' }, { $match: { 'items.sellerId': sellerId } },
      { $sort: { paidAt: -1 } },
      { $project: { _id: 1, product: '$items.name', date: '$paidAt', quantity: { $literal: 1 },
        gross: '$items.price', commission: '$items.commission', net: '$items.net' } },
    ];
  } else if (section === 'reviews') {
    const own = await products.find({ sellerId }, { projection: { _id: 1 } }).toArray();
    const match = { productId: { $in: own.map((p) => String(p._id)) }, removed: { $ne: true } };
    if (Number(req.query.rating)) match.rating = Number(req.query.rating);
    source = db.collection('reviews');
    pipeline = [{ $match: match }, { $sort: { updatedAt: -1 } }];
  } else if (section !== 'products') {
    return res.status(404).json({ message: 'Not found' });
  }

  const [result] = await source.aggregate(
    [...pipeline, { $facet: { items: paging, count: [{ $count: 'n' }] } }]).toArray();
  const total = result.count[0]?.n ?? 0;
  res.json({ items: result.items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
});

router.patch('/products/:id', async (req, res) => {
  const { id } = req.params;
  const { name, price, archive } = req.body ?? {};
  const changes = { updatedAt: new Date() };
  if (archive) changes.status = 'archived';
  else if (String(name ?? '').trim() && Number(price) > 0) {
    Object.assign(changes, { name: String(name).trim(), price: Number(price),
      finalPrice: Number(price), discountPrice: null, status: 'pending' });
  } else return res.status(400).json({ message: 'Valid name and price are required' });

  const result = ObjectId.isValid(id) &&
    await products.updateOne({ _id: new ObjectId(id), sellerId: req.user.id }, { $set: changes });
  if (!result?.matchedCount) return res.status(404).json({ message: 'Product not found' });
  res.json({ message: 'Product updated' });
});

export default router;