import { v2 as cloudinary } from 'cloudinary';
import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { db } from '../../config/db.js';
import { verifyToken, verifyBuyer } from '../../middleware/auth.js';

const router = Router();
const orders = db.collection('orders');
const SSL = 'https://sandbox.sslcommerz.com';

router.post('/init', verifyToken, verifyBuyer, async (req, res) => {
  const { productId } = req.body ?? {};
  const product = ObjectId.isValid(productId) && await db.collection('products')
    .findOne({ _id: new ObjectId(productId), status: 'approved' });
  if (!product) return res.status(404).json({ message: 'Product not found' });

  const owned = await orders.findOne({ buyerId: req.user.id, status: 'paid', 'items.productId': productId });
  if (owned) return res.status(409).json({ message: 'You already bought this product' });

  const orderId = new ObjectId();
  const amount = product.finalPrice; // price always comes from the database
  const commission = Math.round(amount * 10) / 100;
  await orders.insertOne({
    _id: orderId,
    buyerId: req.user.id,
    buyerEmail: req.user.email,
    items: [{ productId, name: product.name, sellerId: product.sellerId, price: amount,
      commission, net: amount - commission }],
    total: amount,
    status: 'pending',
    createdAt: new Date(),
  });

  const callback = (name) => `${process.env.SERVER_URL}/api/payments/${name}`;
  const response = await fetch(`${SSL}/gwprocess/v4/api.php`, {
    method: 'POST',
    body: new URLSearchParams({
      store_id: process.env.SSLCZ_STORE_ID,
      store_passwd: process.env.SSLCZ_STORE_PASSWORD,
      total_amount: String(amount),
      currency: 'BDT',
      tran_id: String(orderId),
      success_url: callback('success'),
      fail_url: callback('fail'),
      cancel_url: callback('cancel'),
      ipn_url: callback('success'),
      cus_name: req.user.name,
      cus_email: req.user.email,
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: '01700000000',
      shipping_method: 'NO',
      product_name: product.name,
      product_category: product.category,
      product_profile: 'non-physical-goods',
    }),
  });
  const data = await response.json();
  if (data.status !== 'SUCCESS') return res.status(502).json({ message: 'Payment could not start' });
  res.json({ url: data.GatewayPageURL });
});

router.post('/success', async (req, res) => {
  const { val_id, tran_id } = req.body ?? {};
  const failed = `${process.env.CLIENT_URL}/payment/failed`;
  if (!val_id || !ObjectId.isValid(tran_id)) return res.redirect(303, failed);

  const query = new URLSearchParams({
    val_id,
    store_id: process.env.SSLCZ_STORE_ID,
    store_passwd: process.env.SSLCZ_STORE_PASSWORD,
    format: 'json',
  });
  const check = await (await fetch(`${SSL}/validator/api/validationserverAPI.php?${query}`)).json();
  const order = await orders.findOne({ _id: new ObjectId(tran_id) });
  const valid = order && ['VALID', 'VALIDATED'].includes(check.status) &&
    check.tran_id === tran_id && Number(check.amount) === order.total;
  if (!valid) return res.redirect(303, failed);

  const result = await orders.updateOne(
    { _id: order._id, status: { $ne: 'paid' } },
    { $set: { status: 'paid', paidAt: new Date() } });
  if (result.modifiedCount) {
    await db.collection('payments').insertOne({
      transactionId: check.bank_tran_id, orderId: tran_id, buyerId: order.buyerId,
      gateway: 'SSLCommerz', amount: order.total, status: 'paid', validatedAt: new Date(),
    });
    await db.collection('products').updateOne(
      { _id: new ObjectId(order.items[0].productId) }, { $inc: { totalSales: 1 } });
  }
  res.redirect(303, `${process.env.CLIENT_URL}/payment/success`);
});

for (const [path, status, page] of [['/fail', 'failed', 'failed'], ['/cancel', 'cancelled', 'cancelled']]) {
  router.post(path, async (req, res) => {
    const id = req.body?.tran_id;
    if (ObjectId.isValid(id)) {
      await orders.updateOne({ _id: new ObjectId(id), status: 'pending' }, { $set: { status } });
    }
    res.redirect(303, `${process.env.CLIENT_URL}/payment/${page}`);
  });
}

router.get('/my-orders', verifyToken, verifyBuyer, async (req, res) => {
  res.json(await orders.find({ buyerId: req.user.id }).sort({ createdAt: -1 }).toArray());
});

router.get('/download/:orderId', verifyToken, verifyBuyer, async (req, res) => {
  const { orderId } = req.params;
  const order = ObjectId.isValid(orderId) && await orders.findOne(
    { _id: new ObjectId(orderId), buyerId: req.user.id, status: 'paid' });
  if (!order) return res.status(404).json({ message: 'Purchase not found' });

  const product = await db.collection('products')
    .findOne({ _id: new ObjectId(order.items[0].productId) });
  if (!product) return res.status(404).json({ message: 'File is no longer available' });

  const url = cloudinary.utils.private_download_url(product.storageKey, '', {
    resource_type: 'raw',
    type: 'authenticated',
    attachment: true,
    expires_at: Math.floor(Date.now() / 1000) + 300,
  });
  res.json({ url });
});
export default router;