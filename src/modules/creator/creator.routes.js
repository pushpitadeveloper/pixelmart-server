import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';

const router = Router();

router.get('/', async (req, res) => {
  const top = await db.collection('products').aggregate([
    { $match: { status: 'approved' } },
    { $group: { _id: '$sellerId', products: { $sum: 1 } } },
    { $sort: { products: -1 } },
    { $limit: 8 },
  ]).toArray();
  const users = await db.collection('users').find(
    { _id: { $in: top.map((t) => new ObjectId(t._id)) }, status: { $ne: 'blocked' } },
    { projection: { name: 1, image: 1, bio: 1 } }).toArray();
  res.json(users.map((u) => ({ ...u, products: top.find((t) => t._id === String(u._id)).products })));
});

export default router;