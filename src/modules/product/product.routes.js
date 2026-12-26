import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';

const router = Router();
const products = db.collection('products');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SORTS = {
  price_asc: { finalPrice: 1 },
  price_desc: { finalPrice: -1 },
  newest: { createdAt: -1 },
  popular: { totalSales: -1 },
};
const hidden = { storageKey: 0, rejectionReason: 0 };

router.get('/', async (req, res) => {
  const q = req.query;
  const page = Math.max(parseInt(q.page) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(q.limit) || 12, 1), 48);
  const filter = { status: 'approved' };

  if (q.search) {
    const rx = { $regex: escape(String(q.search)), $options: 'i' };
    filter.$or = ['name', 'description', 'tags', 'sellerName', 'category', 'fileType']
      .map((field) => ({ [field]: rx }));
  }
  if (q.category) filter.category = String(q.category);
  if (q.fileType) filter.fileType = String(q.fileType);
  if (Number(q.rating)) filter.averageRating = { $gte: Number(q.rating) };
  if (q.minPrice || q.maxPrice) {
    filter.finalPrice = {};
    if (q.minPrice) filter.finalPrice.$gte = Number(q.minPrice) || 0;
    if (q.maxPrice) filter.finalPrice.$lte = Number(q.maxPrice) || 0;
  }

  const sort = { ...(SORTS[q.sort] ?? SORTS.newest), _id: 1 };
  const [items, total] = await Promise.all([
    products.find(filter, { projection: hidden })
      .sort(sort).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    products.countDocuments(filter),
  ]);
  res.json({ items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
});

router.get('/:id', async (req, res) => {
  const { id } = req.params;
  const product = ObjectId.isValid(id) && await products.findOne(
    { _id: new ObjectId(id), status: 'approved' }, { projection: hidden });
  if (!product) return res.status(404).json({ message: 'Product not found' });
  res.json(product);
});

export default router;
