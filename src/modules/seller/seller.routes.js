import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';
import { verifyToken, verifyAdmin, verifyBuyer } from '../../middleware/auth.js';

const router = Router();
const applications = db.collection('sellerApplications');

router.post('/apply', verifyToken, verifyBuyer, async (req, res) => {
  const storeName = String(req.body?.storeName ?? '').trim();
  const description = String(req.body?.description ?? '').trim();
  if (!storeName || !description) {
    return res.status(400).json({ message: 'Store name and description are required' });
  }
  try {
    // Creates a new application, or resubmits a rejected one
    await applications.updateOne(
      { userId: req.user.id, status: 'rejected' },
      { $set: { storeName, description, status: 'pending', createdAt: new Date() } },
      { upsert: true });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Already applied' });
    throw error;
  }
  res.status(201).json({ status: 'pending' });
});

router.get('/me', verifyToken, async (req, res) => {
  res.json(await applications.findOne({ userId: req.user.id }));
});

router.get('/', verifyToken, verifyAdmin, async (req, res) => {
  res.json(await applications.find().sort({ createdAt: -1 }).toArray());
});

router.patch('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const { id } = req.params;
  const status = req.body?.status;
  if (!ObjectId.isValid(id) || !['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Invalid request' });
  }
  const application = await applications.findOneAndUpdate(
    { _id: new ObjectId(id), status: 'pending' },
    { $set: { status, reviewedAt: new Date() } });
  if (!application) return res.status(404).json({ message: 'No pending application' });
  if (status === 'approved') {
    await db.collection('users').updateOne(
      { _id: new ObjectId(application.userId), role: 'buyer' },
      { $set: { role: 'seller' } });
  }
  res.json({ status });
});

export default router;
