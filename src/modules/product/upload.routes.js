import { Router } from 'express';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';
import { verifyToken, verifySeller, verifyAdmin } from '../../middleware/auth.js';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const products = db.collection('products');
const CATEGORIES = ['Website Templates', 'UI Kits', 'Source Code', 'Graphics',
  'Illustrations', 'E-books', 'Presentation Templates'];
const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, done) => {
    const ok = file.fieldname === 'productFile'
      ? /\.(zip|pdf)$/i.test(file.originalname)
      : IMAGES.includes(file.mimetype);
    done(ok ? null : new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname), ok);
  },
}).fields([
  { name: 'thumbnail', maxCount: 1 },
  { name: 'previews', maxCount: 4 },
  { name: 'productFile', maxCount: 1 },
]);

const send = (file, options) => new Promise((resolve, reject) => {
  cloudinary.uploader.upload_stream(options, (error, result) =>
    error ? reject(error) : resolve(result)).end(file.buffer);
});

export const sellerProducts = Router();
sellerProducts.use(verifyToken, verifySeller);

sellerProducts.get('/', async (req, res) => {
  res.json(await products.find({ sellerId: req.user.id }, { projection: { storageKey: 0 } })
    .sort({ createdAt: -1 }).toArray());
});

sellerProducts.post('/', upload, async (req, res) => {
  const text = (key) => String(req.body?.[key] ?? '').trim();
  const price = Number(text('price'));
  const discountPrice = text('discountPrice') ? Number(text('discountPrice')) : null;
  const { thumbnail, previews, productFile } = req.files ?? {};

  if (!text('name') || !text('shortDescription') || !text('description')) {
    return res.status(400).json({ message: 'Name and descriptions are required' });
  }
  if (!CATEGORIES.includes(text('category'))) {
    return res.status(400).json({ message: 'Invalid category' });
  }
  if (!(price > 0) || (discountPrice !== null && !(discountPrice > 0 && discountPrice < price))) {
    return res.status(400).json({ message: 'Invalid price or discount price' });
  }
  if (!thumbnail || !previews || !productFile) {
    return res.status(400).json({ message: 'Thumbnail, preview images and product file are required' });
  }

  const [cover, ...shots] = await Promise.all(
    [thumbnail[0], ...previews].map((file) => send(file, { folder: 'pixelmart/images' })));
  const file = productFile[0];
  const extension = file.originalname.split('.').pop().toLowerCase();
  // authenticated = not publicly downloadable
  const stored = await send(file, {
    resource_type: 'raw',
    type: 'authenticated',
    public_id: `pixelmart/files/${new ObjectId()}.${extension}`,
  });

  const { insertedId } = await products.insertOne({
    name: text('name'),
    category: text('category'),
    shortDescription: text('shortDescription'),
    description: text('description'),
    tags: text('tags').split(',').map((t) => t.trim()).filter(Boolean),
    price,
    discountPrice,
    finalPrice: discountPrice ?? price,
    thumbnail: cover.secure_url,
    previews: shots.map((s) => s.secure_url),
    storageKey: stored.public_id,
    fileType: extension.toUpperCase(),
    fileSize: file.size,
    sellerId: req.user.id,
    sellerName: req.user.name,
    status: 'pending',
    totalSales: 0,
    averageRating: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  res.status(201).json({ id: insertedId, status: 'pending' });
});

sellerProducts.use((error, req, res, next) => {
  if (!(error instanceof multer.MulterError)) return next(error);
  res.status(400).json({ message: `Invalid file type or size (max 10 MB): ${error.field ?? ''}` });
});

export const adminProducts = Router();
adminProducts.use(verifyToken, verifyAdmin);

adminProducts.get('/', async (req, res) => {
  res.json(await products.find({}, { projection: { storageKey: 0 } })
    .sort({ createdAt: -1 }).toArray());
});

adminProducts.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const status = req.body?.status;
  const reason = String(req.body?.reason ?? '').trim();
  if (!ObjectId.isValid(id) || !['approved', 'rejected', 'archived'].includes(status)) {
    return res.status(400).json({ message: 'Invalid request' });
  }
  if (status === 'rejected' && !reason) {
    return res.status(400).json({ message: 'Rejection reason is required' });
  }
  const result = await products.updateOne(
    { _id: new ObjectId(id) },
    { $set: { status, rejectionReason: status === 'rejected' ? reason : null, updatedAt: new Date() } });
  if (!result.matchedCount) return res.status(404).json({ message: 'Product not found' });
  res.json({ status });
});