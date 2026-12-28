import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';
import { verifyToken, verifyBuyer } from '../../middleware/auth.js';

const router = Router();
const reviews = db.collection('reviews');
reviews.createIndex({ buyerId: 1, productId: 1 }, { unique: true }).catch(console.error);

async function updateRating(productId) {
  const [result] = await reviews.aggregate([
    { $match: { productId, removed: { $ne: true } } },
    { $group: { _id: null, average: { $avg: '$rating' } } },
  ]).toArray();
  await db.collection('products').updateOne({ _id: new ObjectId(productId) },
    { $set: { averageRating: Math.round((result?.average ?? 0) * 10) / 10 } });
}

router.get('/', async (req, res) => {
  const filter = { removed: { $ne: true } };
  if (req.query.productId) filter.productId = String(req.query.productId);
  res.json(await reviews.find(filter).sort({ updatedAt: -1 }).limit(20).toArray());
});

// creates the review, or updates it if this buyer already wrote one
router.post('/', verifyToken, verifyBuyer, async (req, res) => {
  const productId = String(req.body?.productId ?? '');
  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment ?? '').trim();
  if (!ObjectId.isValid(productId) || ![1, 2, 3, 4, 5].includes(rating) || !comment) {
    return res.status(400).json({ message: 'Rating (1-5) and comment are required' });
  }
  const order = await db.collection('orders').findOne(
    { buyerId: req.user.id, status: 'paid', 'items.productId': productId });
  if (!order) return res.status(403).json({ message: 'Only verified buyers can review' });

  await reviews.updateOne({ buyerId: req.user.id, productId }, {
    $set: { rating, comment, reviewerName: req.user.name, productName: order.items[0].name, updatedAt: new Date() },
  }, { upsert: true });
  await updateRating(productId);
  res.json({ message: 'Review saved' });
});

router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const review = ObjectId.isValid(id) && await reviews.findOne({ _id: new ObjectId(id) });
  if (!review) return res.status(404).json({ message: 'Review not found' });
  if (review.buyerId === req.user.id) {
    await reviews.deleteOne({ _id: review._id });
  } else if (req.user.role === 'admin' && req.body?.reason) {
    await reviews.updateOne({ _id: review._id },
      { $set: { removed: true, moderationReason: String(req.body.reason) } });
  } else {
    return res.status(403).json({ message: 'Not allowed' });
  }
  await updateRating(review.productId);
  res.json({ message: 'Review removed' });
});

export default router;