import panel from './modules/seller/panel.routes.js';
import manage from './modules/admin/admin.routes.js';
import express from 'express';
import cors from 'cors';
import { toNodeHandler } from 'better-auth/node';
import { connectDB } from './config/db.js';
import { auth } from './config/auth.js';
import products from './modules/product/product.routes.js';
import { sellerProducts, adminProducts } from './modules/product/upload.routes.js';
import sellers from './modules/seller/seller.routes.js';
import payments from './modules/payment/payment.routes.js';
import ai from './modules/ai/ai.routes.js';
import stats from './modules/stats/stats.routes.js';
import reviews from './modules/review/review.routes.js';

await connectDB();
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.all('/api/auth/*splat', toNodeHandler(auth)); // must come before express.json()
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use('/api/payments', payments);
app.use('/api/ai', ai);
app.use('/api/stats', stats);
app.use('/api/seller-panel', panel);
app.use('/api/admin', manage);
app.use('/api/reviews', reviews);
app.get('/', (req, res) => res.send('PixelMart API running'));
app.use('/api/products', products);
app.use('/api/seller/products', sellerProducts);
app.use('/api/admin/products', adminProducts);
app.use('/api/seller-applications', sellers);
app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ message: 'Something went wrong' });
});
if (!process.env.VERCEL) app.listen(process.env.PORT || 5000);
export default app;
