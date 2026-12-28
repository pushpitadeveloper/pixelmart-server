import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';
import { verifyToken, verifyAdmin } from '../../middleware/auth.js';

const router = Router();
const users = db.collection('users');

router.get('/:section', verifyToken, verifyAdmin, async (req, res, next) => {
  const { section } = req.params;
  if (!['users', 'orders', 'payments', 'reviews'].includes(section)) return next();
  res.json(await db.collection(section).find().sort({ _id: -1 }).limit(200).toArray());
});

router.patch('/users/:id', verifyToken, verifyAdmin, async (req, res) => {
  const { id } = req.params;
  const { role, status } = req.body ?? {};
  const changes = {};
  if (['admin', 'seller', 'buyer'].includes(role)) changes.role = role;
  if (['active', 'blocked'].includes(status)) changes.status = status;
  if (!ObjectId.isValid(id) || !Object.keys(changes).length) {
    return res.status(400).json({ message: 'Invalid request' });
  }
  const target = await users.findOne({ _id: new ObjectId(id) });
  if (!target) return res.status(404).json({ message: 'User not found' });

  const losesAdmin = target.role === 'admin' && (changes.status === 'blocked' || (changes.role && changes.role !== 'admin'));
  if (losesAdmin && await users.countDocuments({ role: 'admin', status: 'active' }) <= 1) {
    return res.status(400).json({ message: 'Cannot remove the only active admin' });
  }
  await users.updateOne({ _id: target._id }, { $set: changes });
  res.json({ message: 'User updated' });
});

export default router;